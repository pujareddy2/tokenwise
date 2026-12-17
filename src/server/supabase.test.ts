import { afterEach, describe, expect, it, vi } from "vitest";
import { supabaseAdminFetch } from "@/server/supabase";

function configureSupabase(url = "https://project-ref.supabase.co") {
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test-only-server-key");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
}

describe("server-only Supabase transport", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("sends a single POST to the project RPC URL with secret key in apikey only", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
      void _input;
      void _init;
      return Response.json([{ allowed: false, reason: "invalid_ip_hash" }]);
    });

    const response = await supabaseAdminFetch(
      "/rest/v1/rpc/tokenwise_reserve_intake",
      { method: "POST", body: JSON.stringify({ p_ip_hash: "invalid", p_reservation_usd: 0.025 }) },
      fetchImpl,
    );

    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    const headers = new Headers(init?.headers);
    expect(String(url)).toBe("https://project-ref.supabase.co/rest/v1/rpc/tokenwise_reserve_intake");
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("manual");
    expect(headers.get("apikey")).toBe("sb_secret_test-only-server-key");
    expect(headers.get("Authorization")).toBeNull();
    expect(JSON.parse(String(init?.body))).toEqual({ p_ip_hash: "invalid", p_reservation_usd: 0.025 });
    expect(response.ok).toBe(true);
  });

  it("rejects a Dashboard URL before any network request", async () => {
    configureSupabase("https://supabase.com/dashboard/project/project-ref");
    const fetchImpl = vi.fn(async () => Response.json([]));

    await expect(supabaseAdminFetch("/rest/v1/rpc/tokenwise_reserve_intake", { method: "POST", body: "{}" }, fetchImpl)).rejects.toMatchObject({
      reason: "invalid_base_url",
      errorCode: "invalid_supabase_base_url",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("keeps an HTML 405 diagnostic sanitized and does not follow redirects", async () => {
    configureSupabase();
    const privateBody = "<html>private email person@example.test and secret sb_secret_not-for-logs</html>";
    const fetchImpl = vi.fn(async () => new Response(privateBody, {
      status: 405,
      headers: { "content-type": "text/html; charset=utf-8", server: "gateway-test" },
    }));

    await expect(supabaseAdminFetch("/rest/v1/rpc/tokenwise_reserve_intake", { method: "POST", body: "{}" }, fetchImpl)).rejects.toMatchObject({
      reason: "request_failed",
      statusCode: 405,
      errorCode: undefined,
      operation: "rpc:tokenwise_reserve_intake",
      contentType: "text/html",
      safeMessage: "The endpoint returned HTTP 405 without a PostgREST error code.",
      safeHint: "This may be a gateway, proxy, or URL-routing response; inspect the Supabase API Gateway logs.",
      serverHeader: "gateway-test",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("preserves a redirect response instead of following it with the API key", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => {
      void _input;
      void _init;
      return new Response("", {
        status: 308,
        headers: { location: "https://supabase.com/dashboard/project/redacted", server: "edge-gateway" },
      });
    });

    await expect(supabaseAdminFetch("/rest/v1/rpc/tokenwise_reserve_intake", { method: "POST", body: "{}" }, fetchImpl)).rejects.toMatchObject({
      statusCode: 308,
      safeMessage: "The Supabase endpoint returned a redirect.",
      safeHint: "Use the project's API base URL, not a dashboard URL; redirects are not followed for secret-key requests.",
      serverHeader: "edge-gateway",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0]?.[1]?.redirect).toBe("manual");
  });

  it("extracts a JSON PostgREST code but never exposes raw message or hint", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async () => Response.json({
      code: "PGRST101",
      message: "private email person@example.test and sb_secret_private",
      hint: "sensitive detail",
    }, { status: 405 }));

    await expect(supabaseAdminFetch("/rest/v1/rpc/tokenwise_reserve_intake", { method: "POST", body: "{}" }, fetchImpl)).rejects.toMatchObject({
      statusCode: 405,
      errorCode: "PGRST101",
      contentType: "application/json",
      safeMessage: "PostgREST rejected the HTTP method for this RPC.",
      safeHint: "The client request uses POST; verify the request is reaching the project Data API.",
    });
  });

  it("preserves a successful mocked RPC response", async () => {
    configureSupabase();
    const rpcPayload = [{ allowed: true, reason: "reserved", reservation_id: "00000000-0000-4000-8000-000000000019", estimated_usd: 0.025 }];
    const fetchImpl = vi.fn(async () => Response.json(rpcPayload));

    const response = await supabaseAdminFetch("/rest/v1/rpc/tokenwise_reserve_intake", { method: "POST", body: "{}" }, fetchImpl);
    await expect(response.json()).resolves.toEqual(rpcPayload);
  });

  it("reports network failures without exposing provider exception text", async () => {
    configureSupabase();
    const fetchImpl = vi.fn(async () => { throw new Error("private credential and person@example.test"); });

    await expect(supabaseAdminFetch("/rest/v1/rpc/tokenwise_reserve_intake", { method: "POST", body: "{}" }, fetchImpl)).rejects.toMatchObject({
      reason: "request_failed",
      errorCode: "network_error",
      operation: "rpc:tokenwise_reserve_intake",
    });
  });
});
