import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  calculateActualIntakeUsage: vi.fn(),
  getClientIp: vi.fn(),
  IntakeSafetyError: class IntakeSafetyError extends Error {
    reason: string;
    statusCode?: number;
    errorCode?: string;
    operation?: string;
    contentType?: string;
    safeMessage?: string;
    safeHint?: string;
    serverHeader?: string;
    constructor(reason: string, statusCode?: number, errorCode?: string, operation?: string, contentType?: string, safeMessage?: string, safeHint?: string, serverHeader?: string) {
      super(reason);
      this.reason = reason;
      this.statusCode = statusCode;
      this.errorCode = errorCode;
      this.operation = operation;
      this.contentType = contentType;
      this.safeMessage = safeMessage;
      this.safeHint = safeHint;
      this.serverHeader = serverHeader;
    }
  },
  reconcileIntake: vi.fn(),
  reserveIntake: vi.fn(),
  requestOpenAIResponse: vi.fn(),
}));

vi.mock("@/server/intake/safety", () => ({
  calculateActualIntakeUsage: mocks.calculateActualIntakeUsage,
  getClientIp: mocks.getClientIp,
  IntakeSafetyError: mocks.IntakeSafetyError,
  reconcileIntake: mocks.reconcileIntake,
  reserveIntake: mocks.reserveIntake,
}));

vi.mock("@/lib/intake", async () => ({
  ...(await vi.importActual<typeof import("@/lib/intake")>("@/lib/intake")),
  requestOpenAIResponse: mocks.requestOpenAIResponse,
}));

import { GET, POST } from "@/app/api/intake/route";
import { IntakeProviderError } from "@/lib/intake";

const reservation = {
  reservationId: "00000000-0000-4000-8000-000000000010",
  estimatedUsd: 0.025,
  maxInputTokens: 20_000,
  maxOutputTokens: 800,
  ipHash: "a".repeat(64),
};

const extractedLine = {
  provider: "OpenAI" as const,
  modelId: "gpt-6.3-astra",
  monthlyRequests: 1000,
  averageInputTokens: 100,
  averageOutputTokens: 50,
  taskType: "Chat" as const,
  qualityRequirement: "good enough is fine" as const,
  repeatedPrefixShare: 25,
  eligibleRequests: 100,
  inferredFields: [],
  missingFields: [],
  provenance: {
    provider: "user-provided" as const,
    modelId: "user-provided" as const,
    monthlyRequests: "user-provided" as const,
    averageInputTokens: "user-provided" as const,
    averageOutputTokens: "user-provided" as const,
    taskType: "user-provided" as const,
    qualityRequirement: "user-provided" as const,
    repeatedPrefixShare: "user-provided" as const,
    eligibleRequests: "user-provided" as const,
  },
};

function request() {
  return new Request("http://localhost/api/intake", {
    method: "POST",
    headers: { "content-type": "application/json", "x-vercel-forwarded-for": "203.0.113.50" },
    body: JSON.stringify({ description: "We run a support chat workload every month." }),
  });
}

function providerPayload() {
  return { usage: { input_tokens: 100, output_tokens: 50 }, output_text: JSON.stringify({ lines: [extractedLine], warnings: [] }) };
}

describe("POST /api/intake end-to-end safety and extraction", () => {
  beforeEach(() => {
    vi.stubEnv("OPENAI_API_KEY", "test-openai-key");
    mocks.getClientIp.mockReturnValue("203.0.113.50");
    mocks.reserveIntake.mockResolvedValue(reservation);
    mocks.calculateActualIntakeUsage.mockReturnValue({ inputTokens: 100, outputTokens: 50, actualUsd: 0.012 });
    mocks.reconcileIntake.mockResolvedValue(undefined);
    mocks.requestOpenAIResponse.mockResolvedValue(providerPayload());
  });

  afterEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it("extracts valid structured data, populates the response, and reconciles actual usage", async () => {
    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.lines[0]).toMatchObject({ id: "intake-1", provider: "OpenAI", modelId: "gpt-6.3-astra" });
    expect(payload.providerMode).toBe("openai");
    expect(mocks.requestOpenAIResponse).toHaveBeenCalledWith(expect.objectContaining({ model: "gpt-4.1-mini", description: expect.any(String), maxOutputTokens: 800 }));
    expect(mocks.reconcileIntake).toHaveBeenCalledWith({ reservationId: reservation.reservationId, actualUsd: 0.012 });
  });

  it("returns every independently extracted workload line", async () => {
    const secondLine = {
      ...extractedLine,
      taskType: "Summarisation" as const,
      modelId: "gpt-6.3-astra",
    };
    mocks.requestOpenAIResponse.mockResolvedValueOnce({
      usage: { input_tokens: 100, output_tokens: 50 },
      output_text: JSON.stringify({ lines: [extractedLine, secondLine], warnings: [] }),
    });

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.lines).toHaveLength(2);
    expect(payload.lines.map((line: { taskType: string }) => line.taskType)).toEqual(["Chat", "Summarisation"]);
  });

  it("rejects malformed AI output after the provider response", async () => {
    mocks.requestOpenAIResponse.mockResolvedValueOnce({ usage: { input_tokens: 100, output_tokens: 50 }, output_text: JSON.stringify({ lines: [{ ...extractedLine, modelId: "unknown" }], warnings: [] }) });

    const response = await POST(request());

    expect(response.status).toBe(502);
    expect((await response.json()).code).toBe("invalid_response");
  });

  it("handles timeout, refusal, and provider API failures without exposing details", async () => {
    mocks.requestOpenAIResponse.mockRejectedValueOnce(new IntakeProviderError("timeout"));
    const timeoutResponse = await POST(request());
    expect(timeoutResponse.status).toBe(504);
    expect((await timeoutResponse.json()).code).toBe("incomplete_response");

    mocks.requestOpenAIResponse.mockResolvedValueOnce({ usage: { input_tokens: 100, output_tokens: 50 }, output: [{ content: [{ type: "refusal", refusal: "private provider detail" }] }], output_text: "{}" });
    const refusalResponse = await POST(request());
    expect(refusalResponse.status).toBe(422);
    expect((await refusalResponse.json()).message).not.toContain("private provider detail");

    mocks.requestOpenAIResponse.mockRejectedValueOnce(new IntakeProviderError("http"));
    const apiResponse = await POST(request());
    expect(apiResponse.status).toBe(502);
    expect((await apiResponse.json()).code).toBe("provider_error");
  });

  it("logs classified provider diagnostics without exposing credentials, request text, or raw provider details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubEnv("OPENAI_API_KEY", "sk-synthetic-test-key");
    mocks.requestOpenAIResponse.mockRejectedValueOnce(new IntakeProviderError("http", {
      httpStatus: 401,
      providerCode: "invalid_api_key",
      providerType: "authentication_error",
      contentType: "application/json",
      safeMessage: "Provider authentication was rejected.",
    }));

    const response = await POST(request());
    const responseText = await response.text();
    const diagnosticText = log.mock.calls.flat().join(" ");

    expect(response.status).toBe(502);
    expect(responseText).toContain("Check the configured OpenAI project key");
    expect(diagnosticText).toContain("operation=responses.create provider=openai reason=http status=401 code=invalid_api_key type=authentication_error");
    expect(diagnosticText).toContain("model=gpt-4.1-mini api_key_configured=true api_key_expected_prefix=true");
    expect(diagnosticText).not.toContain("sk-synthetic-test-key");
    expect(diagnosticText).not.toContain("We run a support chat workload");
    expect(diagnosticText).not.toContain(reservation.reservationId);
    expect(responseText).not.toContain("invalid_api_key");
    log.mockRestore();
  });

  it("fails closed when OpenAI configuration is missing", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("ai_unavailable");
    expect(mocks.reserveIntake).not.toHaveBeenCalled();
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("executes explicitly enabled development mock mode without OpenAI, reservation, or reconciliation", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("TOKENWISE_INTAKE_MOCK_MODE", "true");
    vi.stubEnv("OPENAI_API_KEY", "");
    const mockRequest = new Request("http://localhost/api/intake", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ description: "OpenAI gpt-6.2-sol handles 12,000 requests per month for Chat; another workload uses Anthropic claude-sonnet-5-5 for 2,500 requests per month and Summarisation." }),
    });

    const response = await POST(mockRequest);
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("x-tokenwise-intake-mode")).toBe("mock");
    expect(payload.providerMode).toBe("mock");
    expect(payload.lines).toHaveLength(2);
    expect(payload.lines[0]).toMatchObject({ provider: "OpenAI", modelId: "gpt-6.2-sol", monthlyRequests: 12_000 });
    expect(payload.lines[1]).toMatchObject({ provider: "Anthropic", modelId: "claude-sonnet-5-5", monthlyRequests: 2_500 });
    expect(payload.warnings[0]).toContain("not an AI result");
    expect(mocks.reserveIntake).not.toHaveBeenCalled();
    expect(mocks.reconcileIntake).not.toHaveBeenCalled();
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("reports the selected extraction mode without exposing secrets", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("TOKENWISE_INTAKE_MOCK_MODE", "true");

    const response = await GET();

    expect(await response.json()).toEqual({ providerMode: "mock" });
  });

  it("refuses mock mode in production instead of invoking either a mock or paid provider", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TOKENWISE_INTAKE_MOCK_MODE", "true");
    const requestWithBody = request();

    const response = await POST(requestWithBody);
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.code).toBe("ai_unavailable");
    expect(payload.message).toContain("disabled outside development");
    expect(await GET().then((modeResponse) => modeResponse.json())).toEqual({ providerMode: "disabled" });
    expect(mocks.reserveIntake).not.toHaveBeenCalled();
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("prevents provider requests on rate limits, daily cap, and reservation failures", async () => {
    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("rate_limited"));
    expect((await POST(request())).status).toBe(429);

    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("daily_cap_reached"));
    expect((await POST(request())).status).toBe(429);

    mocks.reserveIntake.mockRejectedValueOnce(new Error("reservation failed"));
    expect((await POST(request())).status).toBe(503);
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("explains missing server-side Supabase safety configuration without calling OpenAI", async () => {
    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("not_configured"));

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.code).toBe("safety_unavailable");
    expect(payload.message).toContain("SUPABASE_SECRET_KEY");
    expect(payload.message).toContain(".env.local");
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("identifies a publishable Supabase key before intake can reserve spend", async () => {
    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("publishable_key"));

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.code).toBe("safety_unavailable");
    expect(payload.message).toContain("publishable, not server-side");
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("explains a Supabase Dashboard URL misconfiguration without calling OpenAI", async () => {
    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("invalid_base_url", undefined, "invalid_supabase_base_url", "supabase_configuration"));

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.message).toContain("project's API base URL");
    expect(payload.message).toContain("not a Supabase Dashboard URL");
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
  });

  it("reports missing intake RPC/migration access without revealing provider details", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("rpc_failed", 404, "PGRST202", "rpc:tokenwise_reserve_intake"));

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.message).toContain("intake safety migration");
    expect(JSON.stringify(payload)).not.toContain("private");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("operation=rpc:tokenwise_reserve_intake reason=rpc_failed status=404 code=PGRST202"));
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("keeps a Supabase method failure private while returning targeted setup guidance", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.reserveIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError("rpc_failed", 405, undefined, "rpc:tokenwise_reserve_intake", "text/html", "The endpoint returned HTTP 405 without a PostgREST error code.", "Inspect Supabase API Gateway logs.", "gateway-test"));

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.code).toBe("safety_unavailable");
    expect(payload.message).toContain("HTTP 405");
    expect(JSON.stringify(payload)).not.toContain("gateway-test");
    expect(JSON.stringify(payload)).not.toContain("private");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("status=405 code=none contentType=text/html server=gateway-test"));
    expect(log).toHaveBeenCalledWith(expect.stringContaining("message=The endpoint returned HTTP 405 without a PostgREST error code."));
    expect(mocks.requestOpenAIResponse).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("keeps the reservation held when usage is missing or reconciliation fails", async () => {
    mocks.calculateActualIntakeUsage.mockReturnValueOnce(null);
    const missingUsageResponse = await POST(request());
    expect(missingUsageResponse.status).toBe(503);
    expect((await missingUsageResponse.json()).code).toBe("reconciliation_failed");
    expect(mocks.reconcileIntake).not.toHaveBeenCalled();

    mocks.calculateActualIntakeUsage.mockReturnValueOnce({ inputTokens: 100, outputTokens: 50, actualUsd: 0.012 });
    mocks.reconcileIntake.mockRejectedValueOnce(new Error("reconciliation failed"));
    const failedReconciliationResponse = await POST(request());
    expect(failedReconciliationResponse.status).toBe(503);
    expect((await failedReconciliationResponse.json()).code).toBe("reconciliation_failed");
  });

  it("logs only safe reconciliation diagnostics and confirms provider flow reached reconciliation", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.reconcileIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError(
      "reconciliation_failed",
      404,
      "PGRST202",
      "rpc:tokenwise_reconcile_intake",
      "application/json",
      "PostgREST could not find the RPC in its schema cache.",
      "Confirm the reconciliation function exists and reload the schema cache if needed.",
      "postgrest",
    ));

    const response = await POST(request());
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload.code).toBe("reconciliation_failed");
    expect(payload.message).toBe("AI intake usage could not be reconciled safely.");
    expect(mocks.reserveIntake).toHaveBeenCalledTimes(1);
    expect(mocks.requestOpenAIResponse).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining("usage_reconciliation failed operation=rpc:tokenwise_reconcile_intake status=404 code=PGRST202"));
    expect(log).not.toHaveBeenCalledWith(expect.stringContaining(reservation.reservationId));
    expect(JSON.stringify(payload)).not.toContain("PGRST202");
    log.mockRestore();
  });

  it("logs the cost inputs when provider-failure settlement hits SQL precision edge", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const roundedReservation = { ...reservation, estimatedUsd: 0.005207 };
    mocks.reserveIntake.mockResolvedValueOnce(roundedReservation);
    mocks.requestOpenAIResponse.mockRejectedValueOnce(new IntakeProviderError("network"));
    mocks.reconcileIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError(
      "reconciliation_failed",
      200,
      "actual_cost_exceeds_reservation",
      "rpc:tokenwise_reconcile_intake",
    ));

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(mocks.reserveIntake).toHaveBeenCalledTimes(1);
    expect(mocks.requestOpenAIResponse).toHaveBeenCalledTimes(1);
    expect(mocks.reconcileIntake).toHaveBeenCalledWith({ reservationId: roundedReservation.reservationId, actualUsd: 0.005207 });
    expect(log).toHaveBeenCalledWith(expect.stringContaining(
      "provider_failure_reconciliation failed operation=rpc:tokenwise_reconcile_intake status=200 code=actual_cost_exceeds_reservation model=gpt-4.1-mini reserved_usd=0.005207000 actual_usd=unknown settlement_usd=0.005207000 input_tokens=unknown output_tokens=unknown",
    ));
    expect(log.mock.calls.flat().join(" ")).not.toContain("a".repeat(64));
    log.mockRestore();
  });

  it("logs actual provider token counts and cost when usage reconciliation fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.reserveIntake.mockResolvedValueOnce({ ...reservation, estimatedUsd: 0.005207 });
    mocks.calculateActualIntakeUsage.mockReturnValueOnce({ inputTokens: 9_816, outputTokens: 800, actualUsd: 0.0052064 });
    mocks.reconcileIntake.mockRejectedValueOnce(new mocks.IntakeSafetyError(
      "reconciliation_failed",
      200,
      "actual_cost_exceeds_reservation",
      "rpc:tokenwise_reconcile_intake",
    ));

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(
      "usage_reconciliation failed operation=rpc:tokenwise_reconcile_intake status=200 code=actual_cost_exceeds_reservation model=gpt-4.1-mini reserved_usd=0.005207000 actual_usd=0.005206400 settlement_usd=0.005206400 input_tokens=9816 output_tokens=800",
    ));
    log.mockRestore();
  });
});
