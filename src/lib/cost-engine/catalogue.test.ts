import { describe, expect, it } from "vitest";
import { calculateCostEngine, type QualityTierRecord } from "@/lib/cost-engine";
import type { WorkloadLine } from "@/lib/workload";
import {
  getActivePricingCatalogue,
  VERIFIED_PRICING_CATALOGUE,
  VERIFIED_QUALITY_TIERS,
} from "@/lib/cost-engine/catalogue";

function workload(modelId: string, qualityRequirement: WorkloadLine["qualityRequirement"] = "good enough is fine"): WorkloadLine {
  return {
    id: modelId,
    provider: "Anthropic",
    modelId,
    monthlyRequests: 1_000,
    averageInputTokens: 1_000,
    averageOutputTokens: 500,
    taskType: "Chat",
    qualityRequirement,
    repeatedPrefixShare: 50,
    eligibleRequests: 500,
  };
}

function tier(modelId: string, value: QualityTierRecord["tier"] = "mid"): QualityTierRecord {
  return { modelId, taskType: "Chat", tier: value, verified: true };
}

describe("verified cost-engine catalogue", () => {
  it("disables Haiku caching without cache-write volume or TTL metadata", () => {
    const haiku = VERIFIED_PRICING_CATALOGUE.find((record) => record.modelId === "claude-haiku-5-5");
    expect(haiku?.cacheWritePricePerMillion).toBeNull();

    const result = calculateCostEngine({
      workloads: [workload("claude-haiku-5-5", "cheapest that works")],
      pricingCatalogue: [haiku!],
      qualityTiers: [tier("claude-haiku-5-5", "small")],
    });

    expect(result.workloads[0]?.stageCosts.postCaching).toBe(result.workloads[0]?.stageCosts.postRouting);
    expect(result.workloads[0]?.exclusions).toContainEqual(expect.objectContaining({ code: "cache-disabled" }));
  });

  it("applies Anthropic batch pricing only to verified input and output components", () => {
    const opus = VERIFIED_PRICING_CATALOGUE.find((record) => record.modelId === "claude-opus-5-5");
    const result = calculateCostEngine({
      workloads: [{ ...workload("claude-opus-5-5", "must stay frontier"), repeatedPrefixShare: 0 }],
      pricingCatalogue: [opus!],
      qualityTiers: [tier("claude-opus-5-5", "frontier")],
    });

    expect(opus?.batchEligibleComponents).toEqual({ input: true, output: true, cachedInput: false, cacheWrite: false });
    expect(result.workloads[0]?.stageCosts.postBatch).toBe(10.5);
    expect(result.workloads[0]?.savings.batch).toBe(3.5);
  });

  it("does not batch-discount cached-input or cache-write components", () => {
    const opus = VERIFIED_PRICING_CATALOGUE.find((record) => record.modelId === "claude-opus-5-5");
    const result = calculateCostEngine({
      workloads: [workload("claude-opus-5-5")],
      pricingCatalogue: [{
        ...opus!,
        cacheWritePricePerMillion: 2,
      }],
      qualityTiers: [tier("claude-opus-5-5", "frontier")],
      cacheWriteTokensPerWorkload: { "claude-opus-5-5": 500_000 },
    });

    // Cache charges total $1.10 (cached input + writes) and remain undiscounted;
    // only eligible ordinary input/output costs receive the batch reduction.
    expect(result.workloads[0]?.stageCosts.postCaching).toBe(13.1);
    expect(result.workloads[0]?.stageCosts.postBatch).toBe(10.1);
    expect(result.workloads[0]?.savings.batch).toBe(3);
  });

  it("keeps OpenAI, Gemini, and DeepSeek batch disabled without verified metadata", () => {
    for (const modelId of ["gpt-6.2-sol", "gemini-3.8-flash", "deepseek-v4-pro", "deepseek-flash"]) {
      const record = VERIFIED_PRICING_CATALOGUE.find((candidate) => candidate.modelId === modelId);
      const result = calculateCostEngine({
        workloads: [{ ...workload(modelId), repeatedPrefixShare: 0 }],
        pricingCatalogue: [record!],
        qualityTiers: [tier(modelId)],
      });

      expect(result.workloads[0]?.exclusions).toContainEqual(expect.objectContaining({ code: "batch-disabled" }));
    }
  });

  it("excludes provisional and human-review quality placements from production tiers", () => {
    const modelIds = new Set(VERIFIED_QUALITY_TIERS.map((record) => record.modelId));

    expect(modelIds).toEqual(new Set(["gpt-6.2-sol", "claude-opus-5-5", "claude-sonnet-5-5"]));
    expect(VERIFIED_QUALITY_TIERS.every((record) => record.verified && !record.provisional)).toBe(true);
    expect(modelIds.has("claude-haiku-5-5")).toBe(false);
    expect(modelIds.has("deepseek-v4-pro")).toBe(false);
    expect(modelIds.has("deepseek-flash")).toBe(false);
  });

  it("keeps Gemini promotional pricing active on December 31, 2026", () => {
    const active = getActivePricingCatalogue(new Date("2026-12-31T23:59:59.000Z"));
    const gemini = active.find((record) => record.modelId === "gemini-3.8-flash");

    expect(gemini?.inputPricePerMillion).toBe(0.75);
    expect(gemini?.outputPricePerMillion).toBe(3.75);
  });

  it("excludes Gemini promotional pricing on January 1, 2027 without replacement rates", () => {
    const active = getActivePricingCatalogue(new Date("2027-01-01T00:00:00.000Z"));

    expect(active.some((record) => record.modelId === "gemini-3.8-flash")).toBe(false);
    expect(active.some((record) => record.inputPricePerMillion === 1.5 && record.outputPricePerMillion === 7.5)).toBe(false);
  });
});
