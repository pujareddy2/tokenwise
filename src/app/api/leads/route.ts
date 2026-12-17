import { LeadSubmissionSchema } from "@/lib/leads";
import { createPublicReportUrl } from "@/lib/public-report-url";
import { getClientIp } from "@/server/intake/safety";
import { sendLeadConfirmationEmail } from "@/server/leads/email";
import { consumeLeadRateLimit, LeadStoreError, persistLead } from "@/server/leads/store";
import { getPublicReportById } from "@/server/reports/store";

const MAX_REQUEST_BYTES = 8 * 1024;
const PRIVATE_HEADERS = { "Cache-Control": "no-store" };

async function readBoundedBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_REQUEST_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function failure(status: number, code: string, message: string) {
  return Response.json({ code, message }, { status, headers: PRIVATE_HEADERS });
}

export async function POST(request: Request) {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const bytes = Number(contentLength);
    if (!Number.isSafeInteger(bytes) || bytes < 0) return failure(400, "invalid_request", "The lead request is invalid.");
    if (bytes > MAX_REQUEST_BYTES) return failure(413, "request_too_large", "The request exceeds the maximum allowed size.");
  }
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
    return failure(400, "invalid_request", "Submit lead details as a JSON request.");
  }

  const rawBody = await readBoundedBody(request);
  if (rawBody === null) return failure(413, "request_too_large", "The request exceeds the maximum allowed size.");
  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return failure(400, "invalid_request", "The lead request must contain valid JSON.");
  }
  const parsed = LeadSubmissionSchema.safeParse(body);
  if (!parsed.success) return failure(400, "invalid_request", "Provide a valid email and report ID; optional fields must be within their limits.");

  const ip = getClientIp(request);
  if (!ip) return failure(503, "lead_unavailable", "Lead submission is temporarily unavailable.");
  try {
    await consumeLeadRateLimit(ip);
  } catch (error) {
    if (error instanceof LeadStoreError && error.reason === "rate_limited") {
      return failure(429, "rate_limited", "Too many submissions. Please try again later.");
    }
    console.error("[api/leads] rate limit failed", {
      operation: "lead.rate_limit",
      reason: error instanceof LeadStoreError ? error.reason : "unexpected_error",
      status: error instanceof LeadStoreError ? error.statusCode : undefined,
      code: error instanceof LeadStoreError ? error.errorCode : undefined,
    });
    return failure(503, "lead_unavailable", "Lead submission is temporarily unavailable.");
  }

  const report = await getPublicReportById(parsed.data.reportId);
  if (!report) return failure(404, "report_not_found", "The associated report is unavailable.");

  try {
    await persistLead(parsed.data);
  } catch (error) {
    console.error("[api/leads] lead persistence failed", {
      operation: "lead.persist",
      reason: error instanceof LeadStoreError ? error.reason : "unexpected_error",
      status: error instanceof LeadStoreError ? error.statusCode : undefined,
      code: error instanceof LeadStoreError ? error.errorCode : undefined,
    });
    return failure(503, "lead_persistence_failed", "Your details could not be securely saved. Please try again.");
  }

  const reportUrl = createPublicReportUrl(parsed.data.reportId);
  const emailAccepted = reportUrl
    ? await sendLeadConfirmationEmail({ email: parsed.data.email, reportUrl })
    : false;
  return Response.json({
    success: true,
    emailAccepted,
    message: emailAccepted
      ? "Your details were saved, and the confirmation email was accepted for delivery."
      : "Your details were saved, but the confirmation email could not be accepted. Please keep your report link.",
  }, { status: 201, headers: PRIVATE_HEADERS });
}
