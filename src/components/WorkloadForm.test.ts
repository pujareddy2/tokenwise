import { describe, expect, it } from "vitest";
import { IntakeErrorResponseSchema, IntakeResponseSchema } from "@/lib/intake";
import { intakeResponseToDrafts, updateWorkloadDraft } from "@/components/WorkloadForm";

const extractedResponse = {
  lines: [{
    id: "intake-1",
    provider: "OpenAI" as const,
    modelId: "gpt-6.3-astra",
    monthlyRequests: 12000,
    averageInputTokens: 800,
    averageOutputTokens: null,
    taskType: "Chat" as const,
    qualityRequirement: "good enough is fine" as const,
    repeatedPrefixShare: 20,
    eligibleRequests: 3000,
    inferredFields: ["taskType" as const],
    missingFields: ["averageOutputTokens" as const],
    provenance: {
      provider: "user-provided" as const,
      modelId: "user-provided" as const,
      monthlyRequests: "user-provided" as const,
      averageInputTokens: "user-provided" as const,
      averageOutputTokens: "missing" as const,
      taskType: "inferred" as const,
      qualityRequirement: "user-provided" as const,
      repeatedPrefixShare: "user-provided" as const,
      eligibleRequests: "user-provided" as const,
    },
  }],
  warnings: ["Review inferred and missing fields."],
};

describe("AI intake workload-form integration", () => {
  it("populates editable drafts from a validated extraction without inventing missing values", () => {
    const parsed = IntakeResponseSchema.parse(extractedResponse);
    const [draft] = intakeResponseToDrafts(parsed);

    expect(draft).toMatchObject({
      id: "intake-1",
      provider: "OpenAI",
      modelId: "gpt-6.3-astra",
      monthlyRequests: 12000,
      averageOutputTokens: null,
      missingFields: ["averageOutputTokens"],
      inferredFields: ["taskType"],
    });
  });

  it("allows extracted values to be edited before final workload validation", () => {
    const drafts = intakeResponseToDrafts(IntakeResponseSchema.parse(extractedResponse));
    const edited = updateWorkloadDraft(drafts, 0, "averageOutputTokens", 450);

    expect(edited[0]?.averageOutputTokens).toBe(450);
    expect(edited[0]?.monthlyRequests).toBe(12000);
  });

  it("keeps missing extraction fields visible as incomplete drafts", () => {
    const drafts = intakeResponseToDrafts(IntakeResponseSchema.parse(extractedResponse));

    expect(drafts[0]?.missingFields).toEqual(["averageOutputTokens"]);
    expect(drafts[0]?.averageOutputTokens).toBeNull();
  });

  it("rejects invalid extraction responses before form population", () => {
    const invalid = { ...extractedResponse, lines: [{ ...extractedResponse.lines[0], modelId: "not-in-catalogue" }] };

    expect(IntakeResponseSchema.safeParse(invalid).success).toBe(false);
  });

  it("recognizes API errors so the existing manual form can remain available", () => {
    const error = IntakeErrorResponseSchema.parse({
      fallback: true,
      code: "ai_unavailable",
      message: "AI intake is not configured.",
    });

    expect(error.fallback).toBe(true);
    expect(error.message).toContain("not configured");
  });
});
