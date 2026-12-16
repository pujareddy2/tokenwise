import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  calculateActualIntakeCost: vi.fn(),
  getClientIp: vi.fn(),
  IntakeSafetyError: class IntakeSafetyError extends Error {
    reason: string;
    constructor(reason: string) {
      super(reason);
      this.reason = reason;
    }
  },
  reconcileIntake: vi.fn(),
  reserveIntake: vi.fn(),
  requestOpenAIResponse: vi.fn(),
}));

vi.mock("@/server/intake/safety", () => ({
  calculateActualIntakeCost: mocks.calculateActualIntakeCost,
  getClientIp: mocks.getClientIp,
  IntakeSafetyError: mocks.IntakeSafetyError,
  reconcileIntake: mocks.reconcileIntake,
  reserveIntake: mocks.reserveIntake,
}));

vi.mock("@/lib/intake", async () => ({
  ...(await vi.importActual<typeof import("@/lib/intake")>("@/lib/intake")),
  requestOpenAIResponse: mocks.requestOpenAIResponse,
}));

import { POST } from "@/app/api/intake/route";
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
    mocks.calculateActualIntakeCost.mockReturnValue(0.012);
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
    expect(mocks.requestOpenAIResponse).toHaveBeenCalledWith(expect.objectContaining({ model: "gpt-4.1-mini", description: expect.any(String), maxOutputTokens: 800 }));
    expect(mocks.reconcileIntake).toHaveBeenCalledWith({ reservationId: reservation.reservationId, actualUsd: 0.012 });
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

  it("fails closed when OpenAI configuration is missing", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("ai_unavailable");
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

  it("keeps the reservation held when usage is missing or reconciliation fails", async () => {
    mocks.calculateActualIntakeCost.mockReturnValueOnce(null);
    const missingUsageResponse = await POST(request());
    expect(missingUsageResponse.status).toBe(503);
    expect((await missingUsageResponse.json()).code).toBe("reconciliation_failed");
    expect(mocks.reconcileIntake).not.toHaveBeenCalled();

    mocks.calculateActualIntakeCost.mockReturnValueOnce(0.012);
    mocks.reconcileIntake.mockRejectedValueOnce(new Error("reconciliation failed"));
    const failedReconciliationResponse = await POST(request());
    expect(failedReconciliationResponse.status).toBe(503);
    expect((await failedReconciliationResponse.json()).code).toBe("reconciliation_failed");
  });
});
