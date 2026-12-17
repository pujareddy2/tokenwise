import { CreateReportErrorSchema, CreateReportRequestSchema, CreateReportResponseSchema } from "@/lib/reports";
import { WorkloadLinesSchema } from "@/lib/workload";

type ReportFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export class ReportSubmissionGate {
  private locked = false;

  acquire() {
    if (this.locked) return false;
    this.locked = true;
    return true;
  }

  release() {
    this.locked = false;
  }
}

export function reportSubmitButtonLabel(isSaving: boolean, reportId: string | null) {
  if (isSaving) return "Saving report…";
  if (reportId) return "Report saved · edit to recalculate";
  return "Calculate optimization";
}

export async function createReportForWorkloads(workloads: unknown, fetchImpl: ReportFetch = fetch) {
  const validatedWorkloads = WorkloadLinesSchema.safeParse(workloads);
  if (!validatedWorkloads.success) throw new Error("Review the highlighted workload fields before saving the report.");
  const request = CreateReportRequestSchema.safeParse({ workloads: validatedWorkloads.data });
  if (!request.success) throw new Error("Review the highlighted workload fields before saving the report.");

  let response: Response;
  try {
    response = await fetchImpl("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request.data),
    });
  } catch {
    throw new Error("The report could not be saved. Check your connection and try again.");
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The report service returned an invalid response.");
  }
  if (!response.ok) {
    const error = CreateReportErrorSchema.safeParse(payload);
    throw new Error(error.success ? error.data.message : "The report could not be saved. Please try again.");
  }

  const parsed = CreateReportResponseSchema.safeParse(payload);
  if (!parsed.success) throw new Error("The report service returned an invalid response.");
  return parsed.data;
}
