import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { calculateActualIntakeCost, estimateMaximumIntakeCost, getClientIp, reconcileIntake, reserveIntake } from "@/server/intake/safety";
import { INTAKE_CONFIG } from "@/server/intake/config";

const migrationPath = "supabase/migrations/20261216000000_intake_safety.sql";

function configureSafety() {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-test-key");
  vi.stubEnv("TOKENWISE_INTAKE_IP_HASH_SECRET", "a-32-character-test-hash-secret-value");
}

describe("durable intake safety", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the fixed model, derived limits, and per-thousand pricing units", () => {
    expect(INTAKE_CONFIG.model).toBe("gpt-4.1-mini");
    expect(INTAKE_CONFIG.maxInputTokens).toBeGreaterThan(1_500);
    expect(INTAKE_CONFIG.maxOutputTokens).toBe(800);
    expect(INTAKE_CONFIG.pricing.inputUsdPer1kTokens).toBe(0.0004);
    expect(INTAKE_CONFIG.pricing.outputUsdPer1kTokens).toBe(0.0016);
  });

  it("uses only the trusted Vercel proxy IP header", () => {
    const spoofed = new Request("http://localhost", { headers: { "x-forwarded-for": "203.0.113.20", "x-real-ip": "203.0.113.21" } });
    expect(getClientIp(spoofed)).toBeNull();

    const trusted = new Request("http://localhost", { headers: { "x-vercel-forwarded-for": "203.0.113.22", "x-forwarded-for": "203.0.113.23" } });
    expect(getClientIp(trusted)).toBe("203.0.113.22");
  });

  it("hashes the IP before sending a reservation and handles rate denial", async () => {
    configureSafety();
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { p_ip_hash: string };
      expect(body.p_ip_hash).not.toContain("203.0.113.10");
      return Response.json([{ allowed: false, reason: "rate_limited", reservation_id: null, estimated_usd: null }]);
    });

    await expect(reserveIntake({ ip: "203.0.113.10", fetchImpl })).rejects.toMatchObject({ reason: "rate_limited" });
  });

  it("sends the reservation RPC to Supabase with authenticated hashed-IP payload", async () => {
    configureSafety();
    const reservationId = "00000000-0000-4000-8000-000000000002";
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      void url;
      void init;
      return Response.json([{
        allowed: true,
        reason: "reserved",
        reservation_id: reservationId,
        estimated_usd: estimateMaximumIntakeCost(),
      }]);
    });

    const result = await reserveIntake({ ip: "203.0.113.14", fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    const headers = init?.headers as Record<string, string>;
    const body = JSON.parse(String(init?.body)) as { p_ip_hash: string; p_reservation_usd: number };

    expect(result.reservationId).toBe(reservationId);
    expect(String(url)).toBe("https://example.supabase.co/rest/v1/rpc/tokenwise_reserve_intake");
    expect(init?.method).toBe("POST");
    expect(headers.apikey).toBe("service-role-test-key");
    expect(headers.Authorization).toBe("Bearer service-role-test-key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(body.p_ip_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.p_ip_hash).not.toContain("203.0.113.14");
    expect(body.p_reservation_usd).toBe(estimateMaximumIntakeCost());
  });

  it("reports daily-cap denial without calling OpenAI", async () => {
    configureSafety();
    const fetchImpl = vi.fn(async () => Response.json([{ allowed: false, reason: "daily_cap_reached", reservation_id: null, estimated_usd: null }]));

    await expect(reserveIntake({ ip: "203.0.113.11", fetchImpl })).rejects.toMatchObject({ reason: "daily_cap_reached" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("rejects a reservation amount lower than the locally computed maximum", async () => {
    configureSafety();
    const fetchImpl = vi.fn(async () => Response.json([{ allowed: true, reason: "reserved", reservation_id: "00000000-0000-0000-0000-000000000001", estimated_usd: 0.01 }]));

    await expect(reserveIntake({ ip: "203.0.113.13", fetchImpl })).rejects.toMatchObject({ reason: "rpc_failed" });
  });

  it("rejects missing, fractional, and non-numeric usage data", () => {
    configureSafety();
    expect(calculateActualIntakeCost({})).toBeNull();
    expect(calculateActualIntakeCost({ usage: { input_tokens: 1.5, output_tokens: 2 } })).toBeNull();
    expect(calculateActualIntakeCost({ usage: { input_tokens: "1", output_tokens: 2 } })).toBeNull();
    expect(calculateActualIntakeCost({ usage: { input_tokens: 1, output_tokens: 2 } })).toBeGreaterThan(0);
  });

  it("defines atomic concurrent reservation protection in SQL", () => {
    const migration = readFileSync(migrationPath, "utf8");
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("for update");
    expect(migration).toContain("v_actual_usd + v_reserved_usd + p_reservation_usd > 5");
    expect(migration).toMatch(/'rate_limited'[\s\S]*?return;/);
    expect(migration).toMatch(/'daily_cap_reached'[\s\S]*?return;/);
    expect(migration).toContain("p_ip_hash !~ '^[0-9a-f]{64}$'");
    expect(migration).toContain("p_actual_usd > 5");
    expect(migration).toMatch(/p_actual_usd is null[\s\S]*?return query select false, 'invalid_actual_cost';[\s\S]*?return;/);
    expect(migration).toContain("where usage_day = v_reservation.usage_day");
  });

  it("fails closed when reservation RPC fails", async () => {
    configureSafety();
    const fetchImpl = vi.fn(async () => new Response("provider unavailable", { status: 503 }));

    await expect(reserveIntake({ ip: "203.0.113.12", fetchImpl })).rejects.toMatchObject({ reason: "rpc_failed" });
  });

  it("fails closed on Supabase network errors without exposing provider details", async () => {
    configureSafety();
    const fetchImpl = vi.fn(async () => {
      throw new Error("private provider credential detail");
    });

    await expect(reserveIntake({ ip: "203.0.113.15", fetchImpl })).rejects.toMatchObject({ reason: "rpc_failed", message: "rpc_failed" });
  });

  it("fails closed when Supabase configuration is missing or invalid", async () => {
    vi.stubEnv("SUPABASE_URL", "not-a-url");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    vi.stubEnv("TOKENWISE_INTAKE_IP_HASH_SECRET", "too-short");
    const fetchImpl = vi.fn(async () => Response.json([]));

    await expect(reserveIntake({ ip: "203.0.113.16", fetchImpl })).rejects.toMatchObject({ reason: "not_configured" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("sends reconciliation to the expected authenticated RPC with the original values", async () => {
    configureSafety();
    const reservationId = "00000000-0000-4000-8000-000000000003";
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      void url;
      void init;
      return Response.json([{ reconciled: true, reason: "reconciled" }]);
    });

    await reconcileIntake({ reservationId, actualUsd: 0.0123, fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    const headers = init?.headers as Record<string, string>;
    const body = JSON.parse(String(init?.body)) as { p_reservation_id: string; p_actual_usd: number };

    expect(String(url)).toBe("https://example.supabase.co/rest/v1/rpc/tokenwise_reconcile_intake");
    expect(init?.method).toBe("POST");
    expect(headers.apikey).toBe("service-role-test-key");
    expect(headers.Authorization).toBe("Bearer service-role-test-key");
    expect(body).toEqual({ p_reservation_id: reservationId, p_actual_usd: 0.0123 });
  });

  it("fails closed when reconciliation is rejected", async () => {
    configureSafety();
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      void url;
      return Response.json([{ reconciled: false, reason: "reservation_not_found" }]);
    });

    await expect(reconcileIntake({ reservationId: "00000000-0000-0000-0000-000000000001", actualUsd: 0.01, fetchImpl })).rejects.toMatchObject({ reason: "reconciliation_failed" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("tokenwise_reconcile_intake");
  });
});
