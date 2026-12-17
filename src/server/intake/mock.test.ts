import { describe, expect, it } from "vitest";
import { IntakeModelResponseSchema, IntakeResponseSchema } from "@/lib/intake";
import { createMockIntakeResponse } from "@/server/intake/mock";

describe("development intake mock", () => {
  const threeWorkloads = `
    40,000 customer support conversations monthly. Each request uses 1,200 input tokens and generates 350 output tokens. It requires high-quality responses, 30% of input tokens are repeated, and it can tolerate up to 24 hours of delay. The provider is OpenAI.

    Additionally, we process 15,000 document summaries monthly with 2,000 input tokens and 600 output tokens. Medium-quality responses are acceptable, and 20% of input tokens are repeated. This workload can tolerate a 24-hour delay.

    Furthermore, we handle 10,000 technical code explanations monthly. Each request uses 1,800 input tokens and generates 700 output tokens. It requires high quality, 10% of input tokens are repeated, and it requires quick responses with no 24-hour delay.
  `;

  it("extracts three realistic workloads independently with semantic task and quality mappings", () => {
    const result = createMockIntakeResponse(threeWorkloads);

    expect(result.lines).toHaveLength(3);
    expect(result.lines).toMatchObject([
      {
        provider: "OpenAI",
        modelId: null,
        monthlyRequests: 40_000,
        averageInputTokens: 1_200,
        averageOutputTokens: 350,
        taskType: "RAG/Q&A",
        qualityRequirement: "must stay frontier",
        repeatedPrefixShare: 30,
        eligibleRequests: 40_000,
      },
      {
        provider: null,
        modelId: null,
        monthlyRequests: 15_000,
        averageInputTokens: 2_000,
        averageOutputTokens: 600,
        taskType: "Summarisation",
        qualityRequirement: "good enough is fine",
        repeatedPrefixShare: 20,
        eligibleRequests: 15_000,
      },
      {
        provider: null,
        modelId: null,
        monthlyRequests: 10_000,
        averageInputTokens: 1_800,
        averageOutputTokens: 700,
        taskType: "Code Generation",
        qualityRequirement: "must stay frontier",
        repeatedPrefixShare: 10,
        eligibleRequests: 0,
      },
    ]);
  });

  it("uses the exact Zod output contract and leaves unrecognized values missing", () => {
    const result = createMockIntakeResponse("We process 40,000 conversations every month with 1,200 input tokens and 350 output tokens per request.");

    expect(IntakeResponseSchema.safeParse(result).success).toBe(true);
    expect(result.providerMode).toBe("mock");
    expect(result.lines[0]).toMatchObject({
      monthlyRequests: 40_000,
      averageInputTokens: 1_200,
      averageOutputTokens: 350,
      provider: null,
      modelId: null,
      missingFields: expect.arrayContaining(["provider", "modelId", "taskType", "qualityRequirement"]),
    });
    expect(result.warnings[0]).toContain("not an AI result");
  });

  it("returns separate rows for explicitly separated workload descriptions", () => {
    const result = createMockIntakeResponse(
      "OpenAI gpt-6.2-sol handles 12,000 requests per month for Chat; another workload uses Anthropic claude-sonnet-5-5 for 2,500 requests per month and Summarisation.",
    );

    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]).toMatchObject({ provider: "OpenAI", modelId: "gpt-6.2-sol", monthlyRequests: 12_000, taskType: "Chat" });
    expect(result.lines[1]).toMatchObject({ provider: "Anthropic", modelId: "claude-sonnet-5-5", monthlyRequests: 2_500, taskType: "Summarisation" });
    expect(result.lines.every((line) => IntakeModelResponseSchema.safeParse({ lines: [line], warnings: [] }).success)).toBe(true);
  });

  it("recognizes alternate request, token, delay, and quality wording", () => {
    const result = createMockIntakeResponse("We process 40000 requests monthly. Each request uses 1,200 input tokens and generates 350 output tokens. High-quality answers are required; 30% repeated input; 24-hour delay allowed.");

    expect(result.lines[0]).toMatchObject({
      monthlyRequests: 40_000,
      averageInputTokens: 1_200,
      averageOutputTokens: 350,
      qualityRequirement: "must stay frontier",
      repeatedPrefixShare: 30,
      eligibleRequests: 40_000,
    });
  });

  it("leaves provider and model missing when neither is stated", () => {
    const result = createMockIntakeResponse("15,000 document summaries monthly, using 2,000 input tokens and 600 output tokens per request.");

    expect(result.lines[0]).toMatchObject({ provider: null, modelId: null, taskType: "Summarisation" });
    expect(result.lines[0]?.missingFields).toEqual(expect.arrayContaining(["provider", "modelId", "qualityRequirement", "repeatedPrefixShare", "eligibleRequests"]));
  });

  it("marks explicitly unavailable batch processing as zero eligible requests", () => {
    const result = createMockIntakeResponse("10,000 technical code explanations monthly require quick responses and cannot wait 24 hours.");

    expect(result.lines[0]).toMatchObject({ taskType: "Code Generation", eligibleRequests: 0 });
  });

  it("rejects descriptions with no recognizable workload information", () => {
    expect(() => createMockIntakeResponse("This is a general product description with no usage details.")).toThrow(/could not identify workload information/);
  });

  it("marks a provider inferred from a recognized explicit model identifier", () => {
    const result = createMockIntakeResponse("claude-haiku-5-5 processes 1,000 requests per month.");

    expect(result.lines[0]).toMatchObject({
      provider: "Anthropic",
      modelId: "claude-haiku-5-5",
      inferredFields: ["provider"],
      provenance: { provider: "inferred", modelId: "user-provided" },
    });
  });

  it("rejects invalid mock records rather than returning malformed or fabricated success", () => {
    expect(() => createMockIntakeResponse("Test workload description", {
      lines: [{ provider: "OpenAI", modelId: "invented-model" }],
      warnings: [],
    })).toThrow("Development mock data failed intake schema validation.");
  });
});
