import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateCostEngine } from "@/lib/cost-engine";
import { getActivePricingCatalogue, VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { createDefaultWorkloadLine } from "@/lib/workload";
import { fetchPublicReportById, persistReport, ReportPersistenceError } from "@/server/reports/store";

const reportId = "00000000-0000-4000-8000-000000000041";
const createdAt = "2026-12-16T12:30:00.000Z";
const workloads = [{ ...createDefaultWorkloadLine("store-test"), modelId: "gpt-6.2-sol" }];
const result = calculateCostEngine({
  workloads,
  pricingCatalogue: getActivePricingCatalogue(new Date("2026-12-16T00:00:00.000Z")),
  qualityTiers: VERIFIED_QUALITY_TIERS,
});

function configureSupabase() {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only-service-role-secret");
}

describe("private report persistence", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("inserts only validated workload and server-calculated result and returns the Supabase ID", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://example.supabase.co/rest/v1/tokenwise_reports");
      expect(init?.method).toBe("POST");
      return Response.json([{ id: reportId, created_at: createdAt }]);
    });

    await expect(persistReport({ workloads, result }, fetchImpl)).resolves.toEqual({ reportId, createdAt });

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(String(url)).toBe("https://example.supabase.co/rest/v1/tokenwise_reports");
    expect(init?.method).toBe("POST");
    expect(headers.get("apikey")).toBe("test-only-service-role-secret");
    expect(headers.get("Authorization")).toBe("Bearer test-only-service-role-secret");
    expect(headers.get("Prefer")).toBe("return=representation");
    expect(Object.keys(body).sort()).toEqual(["cost_result", "workload_input"]);
    expect(body.workload_input).toEqual(workloads);
    expect(body.cost_result).toEqual(JSON.parse(JSON.stringify(result)));
  });

  it("accepts a PostgreSQL timestamp with an explicit UTC offset", async () => {
    configureSupabase();
    const offsetCreatedAt = "2026-12-16T12:30:00+00:00";
    const fetchImpl = vi.fn(async () => Response.json([{ id: reportId, created_at: offsetCreatedAt }]));

    await expect(persistReport({ workloads, result }, fetchImpl)).resolves.toEqual({
      reportId,
      createdAt: offsetCreatedAt,
    });
  });

  it("accepts a modern Supabase secret key via apikey only", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test-only-server-key");
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      void url;
      void init;
      return Response.json([{ id: reportId, created_at: createdAt }]);
    });

    await persistReport({ workloads, result }, fetchImpl);
    const [, init] = fetchImpl.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);

    expect(headers.get("apikey")).toBe("sb_secret_test-only-server-key");
    expect(headers.get("Authorization")).toBeNull();
  });

  it("preserves Supabase HTTP status for safe diagnostics without exposing its response body", async () => {
    configureSupabase();
    await expect(persistReport({ workloads, result }, async () => new Response("private database detail", { status: 403 }))).rejects.toMatchObject({
      name: "ReportPersistenceError",
      reason: "unavailable",
      statusCode: 403,
      message: "report_persistence_failed",
    });
  });

  it("fails closed for missing configuration, network errors, HTTP errors, and malformed IDs", async () => {
    const noFetch = vi.fn(async () => Response.json([]));
    await expect(persistReport({ workloads, result }, noFetch)).rejects.toBeInstanceOf(ReportPersistenceError);
    expect(noFetch).not.toHaveBeenCalled();

    configureSupabase();
    const networkError = vi.fn(async () => { throw new Error("private credentials leaked"); });
    await expect(persistReport({ workloads, result }, networkError)).rejects.toThrow("report_persistence_failed");
    await expect(persistReport({ workloads, result }, async () => new Response("internal", { status: 500 }))).rejects.toBeInstanceOf(ReportPersistenceError);
    await expect(persistReport({ workloads, result }, async () => Response.json([{ id: "not-a-uuid", created_at: createdAt }]))).rejects.toBeInstanceOf(ReportPersistenceError);
  });

  it("rejects a publishable Supabase key for private server-side report persistence", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sb_publishable_test-only");
    const fetchImpl = vi.fn(async () => Response.json([{ id: reportId, created_at: createdAt }]));

    await expect(persistReport({ workloads, result }, fetchImpl)).rejects.toMatchObject({
      name: "ReportPersistenceError",
      reason: "publishable_key",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("defines a private RLS-protected report table with no anonymous policies", () => {
    const migration = readFileSync("supabase/migrations/20261216000001_tokenwise_reports.sql", "utf8");
    expect(migration).toContain("create table if not exists public.tokenwise_reports");
    expect(migration).toContain("workload_input jsonb not null");
    expect(migration).toContain("cost_result jsonb not null");
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("revoke all on table public.tokenwise_reports from public, anon, authenticated");
    expect(migration).toContain("grant insert, select on table public.tokenwise_reports to service_role");
    expect(migration.toLowerCase()).not.toContain("create policy");
  });

  it("retrieves a public report through the server-only transport and returns only serialized fields", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toContain("/rest/v1/tokenwise_reports?");
      expect(String(url)).toContain("select=id%2Ccreated_at%2Cworkload_input%2Ccost_result");
      expect(init?.method).toBe("GET");
      return Response.json([{ id: reportId, created_at: createdAt, workload_input: workloads, cost_result: result, email: "private@example.test" }]);
    });

    const report = await fetchPublicReportById(reportId, fetchImpl);
    expect(report?.reportId).toBe(reportId);
    expect(JSON.stringify(report)).not.toContain("private@example.test");
    expect(JSON.stringify(report)).not.toContain("workloadId");
    expect(JSON.stringify(report)).not.toContain("stageCosts");
    const [, init] = fetchImpl.mock.calls[0] ?? [];
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-only-service-role-secret");
  });

  it("does not query on invalid IDs and safely returns unavailable for missing rows or database failures", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async () => Response.json([]));
    await expect(fetchPublicReportById("not-a-uuid", fetchImpl)).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
    await expect(fetchPublicReportById(reportId, fetchImpl)).resolves.toBeNull();
    await expect(fetchPublicReportById(reportId, async () => { throw new Error("private-db-detail"); })).resolves.toBeNull();
    await expect(fetchPublicReportById(reportId, async () => new Response("private-db-detail", { status: 500 }))).resolves.toBeNull();
  });
});
