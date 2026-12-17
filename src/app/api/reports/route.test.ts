import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ persistReport: vi.fn(), ReportPersistenceError: class extends Error {
  constructor(public readonly reason: "not_configured" | "publishable_key" | "unavailable" = "unavailable", public readonly statusCode?: number) { super("test_report_persistence_error"); }
} }));

vi.mock("@/server/reports/store", () => ({ persistReport: mocks.persistReport, ReportPersistenceError: mocks.ReportPersistenceError }));

import { POST } from "@/app/api/reports/route";
import { createDefaultWorkloadLine } from "@/lib/workload";
import { CreateReportResponseSchema } from "@/lib/reports";

const reportId = "00000000-0000-4000-8000-000000000031";
const line = { ...createDefaultWorkloadLine("api-report-1"), modelId: "gpt-6.2-sol" };

function request(body: unknown, contentLength?: string) {
  const headers = new Headers({ "content-type": "application/json" });
  if (contentLength) headers.set("content-length", contentLength);
  return new Request("http://localhost/api/reports", { method: "POST", headers, body: JSON.stringify(body) });
}

describe("POST /api/reports", () => {
  beforeEach(() => {
    mocks.persistReport.mockResolvedValue({ reportId, createdAt: "2026-12-16T00:00:00.000Z" });
  });

  afterEach(() => vi.clearAllMocks());

  it("validates workload input, calculates server-side, persists, and returns the saved authoritative result", async () => {
    const response = await POST(request({ workloads: [line] }));
    const payload = await response.json();
    const stored = mocks.persistReport.mock.calls[0]?.[0];

    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload.reportId).toBe(reportId);
    expect(payload.result.totals.includedWorkloadCount).toBe(1);
    expect(payload.result.workloads[0].currentModelId).toBe("gpt-6.2-sol");
    expect(stored.workloads).toEqual([line]);
    expect(JSON.parse(JSON.stringify(stored.result))).toEqual(payload.result);
    expect(stored.result.totals.currentMonthlyUsd).toBeGreaterThan(0);
  });

  it("calculates multiple extracted workloads and returns an offset timestamp accepted by the client schema", async () => {
    const workloads = [
      line,
      {
        ...line,
        id: "api-report-2",
        modelId: "gpt-6.1-terra",
        monthlyRequests: 15000,
        averageInputTokens: 2000,
        averageOutputTokens: 600,
        taskType: "Summarisation" as const,
      },
      {
        ...line,
        id: "api-report-3",
        modelId: "gpt-6.2-sol",
        monthlyRequests: 10000,
        averageInputTokens: 1800,
        averageOutputTokens: 700,
        taskType: "Code Generation" as const,
      },
    ];
    const createdAt = "2026-12-16T12:30:00+00:00";
    mocks.persistReport.mockResolvedValueOnce({ reportId, createdAt });

    const response = await POST(request({ workloads }));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(CreateReportResponseSchema.safeParse(payload).success).toBe(true);
    expect(payload.createdAt).toBe(createdAt);
    expect(payload.result.workloads).toHaveLength(3);
    expect(mocks.persistReport.mock.calls[0]?.[0].workloads).toEqual(workloads);
  });

  it("rejects malformed, empty, invalid, and client-supplied financial results", async () => {
    const malformed = await POST(new Request("http://localhost/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad json",
    }));
    expect(malformed.status).toBe(400);
    expect((await POST(request({ workloads: [] }))).status).toBe(400);
    expect((await POST(request({ workloads: [{ ...line, monthlyRequests: -1 }] }))).status).toBe(400);
    expect((await POST(request({ workloads: [line], result: { totals: { optimizedMonthlyUsd: 0 } } }))).status).toBe(400);
    expect((await POST(request({ workloads: [{ ...line, costResult: { savings: 999_999 } }] }))).status).toBe(400);
    expect(mocks.persistReport).not.toHaveBeenCalled();
  });

  it("rejects requests above the byte limit before parsing or persistence", async () => {
    const oversized = request({ workloads: [line], padding: "x".repeat(66_000) });
    const response = await POST(oversized);

    expect(response.status).toBe(413);
    expect((await response.json()).code).toBe("request_too_large");
    expect(mocks.persistReport).not.toHaveBeenCalled();
  });

  it("returns a safe error when persistence fails and does not expose internal details", async () => {
    mocks.persistReport.mockRejectedValueOnce(new Error("service_role=private-database-secret"));
    const response = await POST(request({ workloads: [line] }));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.message).toBe("The report could not be securely saved. Please try again.");
    expect(JSON.stringify(payload)).not.toContain("private-database-secret");
  });

  it("explains server-side Supabase configuration without disclosing any key", async () => {
    mocks.persistReport.mockRejectedValueOnce(new mocks.ReportPersistenceError("not_configured"));
    const response = await POST(request({ workloads: [line] }));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.message).toContain("SUPABASE_SECRET_KEY");
    expect(payload.message).toContain(".env.local");
    expect(JSON.stringify(payload)).not.toMatch(/sb_secret_[A-Za-z0-9_-]{20,}|eyJ[a-zA-Z0-9_-]+\./);
  });

  it("identifies a publishable key as insufficient for private report writes", async () => {
    mocks.persistReport.mockRejectedValueOnce(new mocks.ReportPersistenceError("publishable_key"));
    const response = await POST(request({ workloads: [line] }));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.message).toContain("publishable, not server-side");
    expect(JSON.stringify(payload)).not.toMatch(/sb_secret_[A-Za-z0-9_-]{20,}|eyJ[a-zA-Z0-9_-]+\./);
  });

  it("gives safe migration guidance for Supabase forbidden or missing-table responses", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.persistReport.mockRejectedValueOnce(new mocks.ReportPersistenceError("unavailable", 403));

    const response = await POST(request({ workloads: [line] }));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.message).toContain("report migration");
    expect(JSON.stringify(payload)).not.toContain("private");
    expect(log).toHaveBeenCalledWith("[api/reports] report operation failed", { reason: "unavailable", statusCode: 403 });
    log.mockRestore();
  });

  it("keeps service-role environment variables out of client modules", () => {
    const clientFiles = [
      "src/components/WorkloadForm.tsx",
      "src/components/ResultsDashboard.tsx",
      "src/app/page.tsx",
      "src/lib/reports-client.ts",
    ];
    for (const file of clientFiles) {
      expect(readFileSync(file, "utf8"), file).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    }
  });
});
