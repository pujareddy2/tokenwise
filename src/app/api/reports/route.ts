import { calculateCostEngine } from "@/lib/cost-engine";
import { getActivePricingCatalogue, VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { CreateReportRequestSchema } from "@/lib/reports";
import { persistReport, ReportPersistenceError } from "@/server/reports/store";

const MAX_REQUEST_BYTES = 64 * 1024;
const PRIVATE_RESPONSE_HEADERS = { "Cache-Control": "no-store" };

async function readBoundedBody(request: Request): Promise<{ text: string } | { tooLarge: true } | { invalid: true }> {
  if (!request.body) return { text: "" };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_REQUEST_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // The request is already over the limit; cancellation is best effort.
        }
        return { tooLarge: true };
      }
      chunks.push(value);
    }
    const body = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(body) };
  } catch {
    return { invalid: true };
  }
}

function failure(status: number, code: "invalid_request" | "request_too_large" | "report_unavailable", message: string) {
  return Response.json({ code, message }, { status, headers: PRIVATE_RESPONSE_HEADERS });
}

export async function POST(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const declaredBytes = Number(contentLength);
    if (!Number.isSafeInteger(declaredBytes) || declaredBytes < 0) {
      return failure(400, "invalid_request", "The report request is invalid.");
    }
    if (declaredBytes > MAX_REQUEST_BYTES) {
      return failure(413, "request_too_large", "The workload request exceeds the maximum allowed size.");
    }
  }

  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return failure(400, "invalid_request", "Submit workloads as a JSON request.");
  }

  const body = await readBoundedBody(request);
  if ("tooLarge" in body) {
    return failure(413, "request_too_large", "The workload request exceeds the maximum allowed size.");
  }
  if ("invalid" in body) {
    return failure(400, "invalid_request", "The report request could not be read.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body.text);
  } catch {
    return failure(400, "invalid_request", "The report request must contain valid JSON.");
  }

  const parsed = CreateReportRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return failure(400, "invalid_request", "Provide one or more valid workload rows without calculated results.");
  }

  try {
    const result = calculateCostEngine({
      workloads: parsed.data.workloads,
      pricingCatalogue: getActivePricingCatalogue(),
      qualityTiers: VERIFIED_QUALITY_TIERS,
    });
    const report = await persistReport({ workloads: parsed.data.workloads, result });
    return Response.json({ ...report, result }, { status: 201, headers: PRIVATE_RESPONSE_HEADERS });
  } catch (error) {
    if (error instanceof ReportPersistenceError && error.reason === "not_configured") {
      return failure(503, "report_unavailable", "Report storage needs SUPABASE_SECRET_KEY (or legacy SUPABASE_SERVICE_ROLE_KEY) in the project-root .env.local or .env. Restart the development server after configuring it.");
    }
    if (error instanceof ReportPersistenceError && error.reason === "publishable_key") {
      return failure(503, "report_unavailable", "The configured Supabase key is publishable, not server-side. Set SUPABASE_SECRET_KEY to your project's sb_secret_ key (or use the legacy service-role key) in the project-root .env, then restart the development server.");
    }
    const statusCode = error instanceof ReportPersistenceError ? error.statusCode : undefined;
    console.error("[api/reports] report operation failed", {
      reason: error instanceof ReportPersistenceError ? error.reason : "calculation_or_unexpected_error",
      statusCode,
    });
    if (error instanceof ReportPersistenceError && statusCode === 401) return failure(503, "report_unavailable", "Supabase rejected the server key. Check that SUPABASE_SECRET_KEY is a server-only secret key.");
    if (error instanceof ReportPersistenceError && (statusCode === 403 || statusCode === 404)) return failure(503, "report_unavailable", "Supabase denied report storage. Confirm the report migration is applied and the server key has access.");
    return failure(503, "report_unavailable", "The report could not be securely saved. Please try again.");
  }
}
