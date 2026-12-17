import { describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/intake/route";
import { extractOutputText, INTAKE_SYSTEM_PROMPT, IntakeModelResponseSchema, IntakeRequestSchema, IntakeResponseSchema, requestOpenAIResponse } from "@/lib/intake";
import { INTAKE_CONFIG } from "@/server/intake/config";

const completeLine = {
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

describe("intake schemas", () => {
  it("instructs intake to keep distinct recurring workloads in separate lines", () => {
    expect(INTAKE_SYSTEM_PROMPT).toContain("one workload line for each distinct recurring workload");
    expect(INTAKE_SYSTEM_PROMPT).toContain("do not merge separate workloads into one line");
  });

  it("validates bounded natural-language requests", () => {
    expect(IntakeRequestSchema.safeParse({ description: "We run 1,000 chat requests each month." }).success).toBe(true);
    expect(IntakeRequestSchema.safeParse({ description: "short" }).success).toBe(false);
    expect(IntakeRequestSchema.safeParse({ description: "x".repeat(1501) }).success).toBe(false);
  });

  it("preserves missing values instead of accepting invented defaults", () => {
    const parsed = IntakeModelResponseSchema.safeParse({
      lines: [{ ...completeLine, averageOutputTokens: null, missingFields: ["averageOutputTokens"], provenance: { ...completeLine.provenance, averageOutputTokens: "missing" } }],
      warnings: ["Review missing values."],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.lines[0].averageOutputTokens).toBeNull();
  });

  it("rejects invalid catalogue models and request relationships", () => {
    expect(IntakeModelResponseSchema.safeParse({ lines: [{ ...completeLine, modelId: "unknown-model" }], warnings: [] }).success).toBe(false);
    expect(IntakeModelResponseSchema.safeParse({ lines: [{ ...completeLine, eligibleRequests: 1001 }], warnings: [] }).success).toBe(false);
  });

  it("requires generated ids in the final response schema", () => {
    expect(IntakeResponseSchema.safeParse({ lines: [{ id: "intake-1", ...completeLine }], warnings: [] }).success).toBe(true);
    expect(IntakeResponseSchema.safeParse({ lines: [{ ...completeLine }], warnings: [] }).success).toBe(false);
  });

  it("does not allow inferred values to be labeled as user-provided", () => {
    expect(IntakeModelResponseSchema.safeParse({ lines: [{ ...completeLine, inferredFields: ["monthlyRequests"], provenance: { ...completeLine.provenance, monthlyRequests: "user-provided" } }], warnings: [] }).success).toBe(false);
    expect(IntakeModelResponseSchema.safeParse({ lines: [{ ...completeLine, inferredFields: ["monthlyRequests"], provenance: { ...completeLine.provenance, monthlyRequests: "inferred" } }], warnings: [] }).success).toBe(true);
  });

  it("detects refusal before any output_text shortcut", () => {
    expect(extractOutputText({ output_text: "{}", output: [{ content: [{ type: "refusal" }] }] })).toEqual({ refusal: true });
  });

  it("keeps the timeout active through response-body parsing", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const signal = init?.signal;
      return {
        ok: true,
        text: () => new Promise<never>((_, reject) => signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true })),
        headers: new Headers({ "content-type": "application/json" }),
      } as unknown as Response;
    });
    await expect(requestOpenAIResponse({ apiKey: "test", model: "test-model", description: "A valid workload description.", timeoutMs: 5, fetchImpl })).rejects.toMatchObject({ reason: "timeout" });
  });

  it("sends the Responses API request using the configured model and strict structured output", async () => {
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe("https://api.openai.com/v1/responses");
      expect(init?.method).toBe("POST");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer synthetic-test-key");
      const body = JSON.parse(String(init?.body)) as { model: string; text: { format: { type: string; strict: boolean } } };
      expect(body.model).toBe(INTAKE_CONFIG.model);
      expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
      return Response.json({ output_text: "{}" });
    });

    await requestOpenAIResponse({ apiKey: "synthetic-test-key", model: INTAKE_CONFIG.model, description: "A valid workload description.", fetchImpl });
  });

  it.each([
    [400, "unsupported_parameter", "invalid_request_error"],
    [401, "invalid_api_key", "authentication_error"],
    [403, "unclassified", "permission_error"],
    [404, "model_not_found", "invalid_request_error"],
    [429, "insufficient_quota", "insufficient_quota"],
    [503, "server_error", "server_error"],
  ])("preserves safe provider diagnostics for HTTP %s without exposing raw error content", async (status, code, type) => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: {
      code,
      type,
      message: "private test prompt and sk-test-secret must never be propagated",
    } }), { status, headers: { "content-type": "application/json" } }));

    let captured: unknown;
    try {
      await requestOpenAIResponse({ apiKey: "synthetic-test-key", model: INTAKE_CONFIG.model, description: "private test prompt", fetchImpl });
    } catch (error) {
      captured = error;
    }
    expect(captured).toMatchObject({
      reason: "http",
      diagnostics: { httpStatus: status, providerCode: code, providerType: type },
    });
    expect(JSON.stringify(captured)).not.toContain("private test prompt");
    expect(JSON.stringify(captured)).not.toContain("sk-test-secret");
    expect(JSON.stringify(captured)).not.toContain("must never be propagated");
  });

  it("classifies an HTML gateway error using status and content type, not invented PostgREST details", async () => {
    const fetchImpl = vi.fn(async () => new Response("<html>gateway private content</html>", {
      status: 405,
      headers: { "content-type": "text/html" },
    }));

    await expect(requestOpenAIResponse({ apiKey: "synthetic-test-key", model: INTAKE_CONFIG.model, description: "A valid workload description.", fetchImpl }))
      .rejects.toMatchObject({ reason: "http", diagnostics: { httpStatus: 405, contentType: "text/html", providerCode: "unclassified" } });
  });

  it("distinguishes a network failure from provider HTTP errors", async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError("private network details"); });

    await expect(requestOpenAIResponse({ apiKey: "synthetic-test-key", model: INTAKE_CONFIG.model, description: "A valid workload description.", fetchImpl }))
      .rejects.toMatchObject({ reason: "network" });
  });

  it("identifies successful HTTP responses with malformed JSON", async () => {
    const fetchImpl = vi.fn(async () => new Response("not-json", {
      status: 200,
      headers: { "content-type": "application/json" },
    }));

    await expect(requestOpenAIResponse({ apiKey: "synthetic-test-key", model: INTAKE_CONFIG.model, description: "A valid workload description.", fetchImpl }))
      .rejects.toMatchObject({ reason: "invalid_json", diagnostics: { httpStatus: 200 } });
  });

  it("sends the configured output limit to OpenAI", async () => {
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { model: string; max_output_tokens: number };
      expect(body.model).toBe(INTAKE_CONFIG.model);
      expect(body.max_output_tokens).toBe(INTAKE_CONFIG.maxOutputTokens);
      return Response.json({ status: "incomplete" });
    });
    await requestOpenAIResponse({ apiKey: "test", model: INTAKE_CONFIG.model, description: "A valid workload description.", maxInputTokens: INTAKE_CONFIG.maxInputTokens, maxOutputTokens: INTAKE_CONFIG.maxOutputTokens, fetchImpl });
  });

  it("reserves for the complete maximum-size request, not only description length", async () => {
    let serializedRequestBytes = 0;
    const fetchImpl = vi.fn(async (_input: string | URL | Request, init?: RequestInit) => {
      serializedRequestBytes = new TextEncoder().encode(String(init?.body)).length;
      return Response.json({ status: "incomplete" });
    });
    await requestOpenAIResponse({
      apiKey: "test",
      model: INTAKE_CONFIG.model,
      description: "�".repeat(1_500),
      maxInputTokens: INTAKE_CONFIG.maxInputTokens,
      maxOutputTokens: INTAKE_CONFIG.maxOutputTokens,
      fetchImpl,
    });
    expect(serializedRequestBytes).toBeLessThanOrEqual(INTAKE_CONFIG.maxInputTokens);
    expect(INTAKE_CONFIG.maxInputTokens).toBeGreaterThan(1_500);
  });

  it("rejects a serialized request that exceeds the reservation ceiling before fetch", async () => {
    const fetchImpl = vi.fn();
    await expect(requestOpenAIResponse({
      apiKey: "test",
      model: INTAKE_CONFIG.model,
      description: "�".repeat(5_000),
      maxInputTokens: INTAKE_CONFIG.maxInputTokens,
      maxOutputTokens: INTAKE_CONFIG.maxOutputTokens,
      fetchImpl,
    })).rejects.toMatchObject({ reason: "input_limit_exceeded" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("fails closed even when the old environment flag is set", async () => {
    const previous = process.env.TOKENWISE_DURABLE_INTAKE_SAFETY;
    process.env.TOKENWISE_DURABLE_INTAKE_SAFETY = "enabled";
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    try {
      const response = await POST(new Request("http://localhost/api/intake", { method: "POST", body: JSON.stringify({ description: "A valid workload description." }), headers: { "content-type": "application/json" } }));
      expect(response.status).toBe(503);
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
      if (previous === undefined) delete process.env.TOKENWISE_DURABLE_INTAKE_SAFETY;
      else process.env.TOKENWISE_DURABLE_INTAKE_SAFETY = previous;
    }
  });
});
