import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { LeadSubmission } from "@/lib/leads";
import { consumeLeadRateLimit, LeadStoreError, persistLead } from "@/server/leads/store";

const reportId = "00000000-0000-4000-8000-000000000051";
const lead: LeadSubmission = {
  reportId,
  email: "user@example.test",
  companyName: "Example Co",
  jobRole: "Engineering",
  monthlySpendBand: "1k_10k",
};

function configureSupabase() {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-secret");
  vi.stubEnv("TOKENWISE_INTAKE_IP_HASH_SECRET", "a-test-only-secret-with-at-least-32-characters");
}

describe("server-side lead storage and rate limiting", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("hashes the trusted IP before calling the atomic rate-limit RPC", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      expect(String(url)).toBe("https://example.supabase.co/rest/v1/rpc/tokenwise_consume_lead_rate_limit");
      expect(init?.method).toBe("POST");
      return Response.json([{ allowed: true, reason: "allowed" }]);
    });
    await expect(consumeLeadRateLimit("203.0.113.15", fetchImpl)).resolves.toBeUndefined();
    const body = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)) as { p_ip_hash: string };
    expect(body.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(body)).not.toContain("203.0.113.15");
  });

  it("fails closed on unconfigured or malformed limiter responses and maps rate limits safely", async () => {
    await expect(consumeLeadRateLimit("203.0.113.15", vi.fn())).rejects.toMatchObject({ reason: "not_configured" });
    configureSupabase();
    await expect(consumeLeadRateLimit("203.0.113.15", async () => Response.json([{ allowed: false, reason: "rate_limited" }]))).rejects.toMatchObject({ reason: "rate_limited" });
    await expect(consumeLeadRateLimit("203.0.113.15", async () => Response.json({ unexpected: true }))).rejects.toBeInstanceOf(LeadStoreError);
    await expect(consumeLeadRateLimit("203.0.113.15", async () => { throw new Error("secret"); })).rejects.toMatchObject({ reason: "request_failed" });
  });

  it("persists only the permitted lead fields using the server-only Supabase transport", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(init?.method).toBe("POST");
      return Response.json([{ id: "00000000-0000-4000-8000-000000000052", created_at: "2026-12-16T12:00:00.000Z" }]);
    });
    await expect(persistLead(lead, fetchImpl)).resolves.toEqual({ persisted: true });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(String(url)).toBe("https://example.supabase.co/rest/v1/tokenwise_leads");
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["company_name", "email", "job_role", "monthly_spend_band", "report_id"]);
    expect(body).not.toHaveProperty("ip");
    expect(body).not.toHaveProperty("cost_result");
    expect(new Headers(init?.headers).get("Prefer")).toBe("resolution=ignore-duplicates,return=representation");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-service-role-secret");
  });

  it("treats an ignored duplicate response as an idempotent save", async () => {
    configureSupabase();
    await expect(persistLead(lead, async () => Response.json([], { status: 201 }))).resolves.toEqual({ persisted: true });
  });

  it("accepts HTTP 201 with an empty body", async () => {
    configureSupabase();
    await expect(persistLead(lead, async () => new Response(null, { status: 201 }))).resolves.toEqual({ persisted: true });
  });

  it("fails safely when the database insert fails and migration denies direct public reads", async () => {
    configureSupabase();
    await expect(persistLead(lead, async () => new Response("database-secret", { status: 500 }))).rejects.toMatchObject({ reason: "request_failed" });
    await expect(persistLead(lead, async () => new Response("forbidden", { status: 403 }))).rejects.toMatchObject({ reason: "request_failed", statusCode: 403 });
    await expect(persistLead(lead, async () => new Response("bad request", { status: 400 }))).rejects.toMatchObject({ reason: "request_failed", statusCode: 400 });
    const migration = readFileSync("supabase/migrations/20261216000002_tokenwise_leads.sql", "utf8").toLowerCase();
    expect(migration).toContain("enable row level security");
    expect(migration).toContain("revoke all on table public.tokenwise_leads from public, anon, authenticated");
    expect(migration).toContain("grant insert, select on table public.tokenwise_leads to service_role");
    expect(migration).toContain("grant execute on function public.tokenwise_consume_lead_rate_limit(text) to service_role");
    expect(migration).toContain("tokenwise_leads_report_email_unique");
    expect(migration).toContain("on public.tokenwise_leads (report_id, lower(email))");
    expect(migration).not.toContain("create policy");
  });
});
