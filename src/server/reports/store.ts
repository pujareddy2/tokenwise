import { z } from "zod";
import { cache } from "react";
import type { CostEngineResult } from "@/lib/cost-engine";
import type { WorkloadLine } from "@/lib/workload";
import { serializePublicReport } from "@/lib/public-report";
import { SupabaseAdminError, supabaseAdminFetch } from "@/server/supabase";

const InsertedReportSchema = z.object({
  id: z.string().uuid(),
  created_at: z.string().datetime({ offset: true }),
});

export class ReportPersistenceError extends Error {
  constructor(
    public readonly reason: "not_configured" | "publishable_key" | "unavailable" = "unavailable",
    public readonly statusCode?: number,
  ) {
    super(reason === "not_configured" ? "report_storage_not_configured" : reason === "publishable_key" ? "report_storage_uses_publishable_key" : "report_persistence_failed");
    this.name = "ReportPersistenceError";
  }
}

type ReportFetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
const ReportIdSchema = z.string().uuid();

export async function persistReport(
  input: { workloads: WorkloadLine[]; result: CostEngineResult },
  fetchImpl?: ReportFetch,
) {
  let response: Response;
  try {
    response = await supabaseAdminFetch("/rest/v1/tokenwise_reports", {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({ workload_input: input.workloads, cost_result: input.result }),
    }, fetchImpl);
  } catch (error) {
    throw new ReportPersistenceError(
      error instanceof SupabaseAdminError && (error.reason === "not_configured" || error.reason === "publishable_key") ? error.reason : "unavailable",
      error instanceof SupabaseAdminError ? error.statusCode : undefined,
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ReportPersistenceError();
  }
  const row = Array.isArray(payload) ? payload[0] : payload;
  const parsed = InsertedReportSchema.safeParse(row);
  if (!parsed.success) throw new ReportPersistenceError();

  return { reportId: parsed.data.id, createdAt: parsed.data.created_at };
}

export async function fetchPublicReportById(reportId: string, fetchImpl?: ReportFetch) {
  if (!ReportIdSchema.safeParse(reportId).success) return null;

  const query = new URLSearchParams({
    select: "id,created_at,workload_input,cost_result",
    id: `eq.${reportId}`,
    limit: "1",
  });
  try {
    const response = await supabaseAdminFetch(`/rest/v1/tokenwise_reports?${query.toString()}`, {
      method: "GET",
    }, fetchImpl);
    const payload: unknown = await response.json();
    const row = Array.isArray(payload) ? payload[0] : null;
    return row ? serializePublicReport(row) : null;
  } catch {
    return null;
  }
}

export const getPublicReportById = cache((reportId: string) => fetchPublicReportById(reportId));
