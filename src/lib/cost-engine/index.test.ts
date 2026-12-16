import { describe, expect, it } from "vitest";
import type {
  CostEngineInput,
  PricingRecord,
  QualityTierRecord,
} from "@/lib/cost-engine";
import { calculateCostEngine } from "@/lib/cost-engine";
import type { WorkloadLine } from "@/lib/workload";

const baseWorkload: WorkloadLine = {
  id: "workload-1",
  provider: "OpenAI",
  modelId: "current-model",
  monthlyRequests: 1_000,
  averageInputTokens: 1_000,
  averageOutputTokens: 500,
  taskType: "Chat",
  qualityRequirement: "good enough is fine",
  repeatedPrefixShare: 0,
  eligibleRequests: 0,
};

function pricing(modelId: string, overrides: Partial<PricingRecord> = {}): PricingRecord {
  return {
    modelId,
    inputPricePerMillion: 10,
    outputPricePerMillion: 10,
    verified: true,
    ...overrides,
  };
}

function quality(modelId: string, tier: "frontier" | "mid" | "small" = "mid"): QualityTierRecord {
  return {
    modelId,
    taskType: "Chat",
    tier,
    verified: true,
  };
}

function calculate(
  workload: Partial<WorkloadLine> = {},
  catalogue: PricingRecord[] = [pricing("current-model")],
  tiers: QualityTierRecord[] = [quality("current-model")],
  extra: Partial<CostEngineInput> = {},
) {
  return calculateCostEngine({
    workloads: [{ ...baseWorkload, ...workload }],
    pricingCatalogue: catalogue,
    qualityTiers: tiers,
    ...extra,
  });
}

describe("calculateCostEngine", () => {
  it("calculates baseline input and output cost independently", () => {
    const result = calculate();

    expect(result.workloads[0].stageCosts.baseline).toBe(15);
    expect(result.workloads[0].stageCosts.postDowngrade).toBe(15);
  });

  it("selects the cheapest eligible verified model for downgrade", () => {
    const result = calculate(
      {},
      [
        pricing("current-model"),
        pricing("cheaper-model", { inputPricePerMillion: 2, outputPricePerMillion: 4 }),
      ],
      [quality("current-model"), quality("cheaper-model")],
    );

    expect(result.workloads[0].primaryModelId).toBe("cheaper-model");
    expect(result.workloads[0].stageCosts.postDowngrade).toBe(4);
  });

  it("keeps frontier requirements on the cheapest verified frontier model", () => {
    const result = calculate(
      { qualityRequirement: "must stay frontier" },
      [
        pricing("current-model", { inputPricePerMillion: 10, outputPricePerMillion: 10 }),
        pricing("mid-model", { inputPricePerMillion: 3, outputPricePerMillion: 4 }),
        pricing("small-model", { inputPricePerMillion: 2, outputPricePerMillion: 2 }),
      ],
      [quality("current-model", "frontier"), quality("mid-model", "mid"), quality("small-model", "small")],
    );

    expect(result.workloads[0].primaryModelId).toBe("current-model");
    expect(result.workloads[0].stageCosts.postDowngrade).toBe(15);
    expect(result.workloads[0].routingModelId).toBeNull();
    expect(result.workloads[0].exclusions).toContainEqual(expect.objectContaining({
      code: "routing-disabled",
      message: "Routing disabled because the must stay frontier requirement prohibits small-tier traffic.",
    }));
  });

  it("routes 40% of easy traffic for a non-small primary", () => {
    const result = calculate(
      { qualityRequirement: "good enough is fine" },
      [
        pricing("current-model", { inputPricePerMillion: 10, outputPricePerMillion: 10 }),
        pricing("mid-model", { inputPricePerMillion: 3, outputPricePerMillion: 4 }),
        pricing("small-model", { inputPricePerMillion: 2, outputPricePerMillion: 2 }),
      ],
      [quality("current-model", "mid"), quality("mid-model", "mid"), quality("small-model", "small")],
    );

    expect(result.workloads[0].primaryModelId).toBe("mid-model");
    expect(result.workloads[0].routingModelId).toBe("small-model");
    expect(result.workloads[0].stageCosts.postRouting).toBe(4.2);
    expect(result.workloads[0].savings.downgrade).toBe(10);
    expect(result.workloads[0].savings.routing).toBe(0.8);
  });

  it("disables routing when every verified small model is not cheaper than primary", () => {
    const result = calculate(
      { qualityRequirement: "good enough is fine" },
      [
        pricing("current-model", { inputPricePerMillion: 10, outputPricePerMillion: 10 }),
        pricing("mid-model", { inputPricePerMillion: 3, outputPricePerMillion: 4 }),
        pricing("small-model", { inputPricePerMillion: 4, outputPricePerMillion: 4 }),
      ],
      [quality("current-model", "mid"), quality("mid-model", "mid"), quality("small-model", "small")],
    );

    expect(result.workloads[0].primaryModelId).toBe("mid-model");
    expect(result.workloads[0].routingModelId).toBeNull();
    expect(result.workloads[0].exclusions).toContainEqual(expect.objectContaining({
      code: "routing-disabled",
      message: "No cheaper verified small-tier routing model was available.",
    }));
  });

  it("allows small models for cheapest-that-works downgrade and disables routing", () => {
    const result = calculate(
      { qualityRequirement: "cheapest that works" },
      [
        pricing("current-model", { inputPricePerMillion: 10, outputPricePerMillion: 10 }),
        pricing("small-model", { inputPricePerMillion: 2, outputPricePerMillion: 2 }),
      ],
      [quality("current-model", "mid"), quality("small-model", "small")],
    );

    expect(result.workloads[0].primaryModelId).toBe("small-model");
    expect(result.workloads[0].routingModelId).toBeNull();
    expect(result.workloads[0].exclusions).toContainEqual(expect.objectContaining({
      code: "routing-disabled",
      message: "Routing disabled because the primary model is already small-tier.",
    }));
  });

  it("applies cache savings using workload-level write volume", () => {
    const result = calculate(
      { repeatedPrefixShare: 50 },
      [pricing("current-model", {
        inputPricePerMillion: 10,
        outputPricePerMillion: 0,
        cachedInputPricePerMillion: 1,
        cacheWritePricePerMillion: 2,
      })],
      [quality("current-model")],
      { cacheWriteTokensPerWorkload: { "workload-1": 1_000 } },
    );

    expect(result.workloads[0].stageCosts.postCaching).toBe(5.5);
    expect(result.workloads[0].savings.caching).toBe(4.5);
  });

  it("allows caching without write volume when cache writes are verified free", () => {
    const result = calculate(
      { repeatedPrefixShare: 50 },
      [pricing("current-model", {
        inputPricePerMillion: 10,
        outputPricePerMillion: 0,
        cachedInputPricePerMillion: 1,
        cacheWritePricePerMillion: 0,
      })],
    );

    expect(result.workloads[0].stageCosts.postCaching).toBe(5.5);
    expect(result.workloads[0].exclusions.some(({ code }) => code === "cache-disabled")).toBe(false);
  });

  it("applies batch discounts only to eligible components and respects cache stacking", () => {
    const common = {
      inputPricePerMillion: 10,
      outputPricePerMillion: 10,
      cachedInputPricePerMillion: 1,
      cacheWritePricePerMillion: 2,
      batchSupported: true,
      batchDiscountRate: 0.5,
      batchEligibleComponents: { input: true, output: true, cachedInput: true, cacheWrite: true },
    } satisfies Partial<PricingRecord>;
    const stacked = calculate(
      { repeatedPrefixShare: 50, eligibleRequests: 500 },
      [pricing("current-model", { ...common, batchStacksWithCaching: true })],
      [quality("current-model")],
      { cacheWriteTokensPerWorkload: { "workload-1": 1_000 } },
    );
    const nonStacked = calculate(
      { repeatedPrefixShare: 50, eligibleRequests: 500 },
      [pricing("current-model", { ...common, batchStacksWithCaching: false })],
      [quality("current-model")],
      { cacheWriteTokensPerWorkload: { "workload-1": 1_000 } },
    );

    expect(stacked.workloads[0].stageCosts.postBatch).toBe(7.88);
    expect(nonStacked.workloads[0].stageCosts.postBatch).toBe(9);
  });

  it("applies the 20% Meterline discount exactly once", () => {
    const result = calculate();
    const workload = result.workloads[0];

    expect(workload.stageCosts.optimized).toBe(12);
    expect(workload.savings.meterline).toBe(3);
    expect(workload.savings.meterline).not.toBe(6);
  });

  it("reconciles total lever savings without double-counting", () => {
    const result = calculate(
      { repeatedPrefixShare: 50, eligibleRequests: 500 },
      [pricing("current-model", {
        inputPricePerMillion: 10,
        outputPricePerMillion: 10,
        cachedInputPricePerMillion: 1,
        cacheWritePricePerMillion: 2,
        batchSupported: true,
        batchDiscountRate: 0.5,
        batchStacksWithCaching: true,
        batchEligibleComponents: { input: true, output: true, cachedInput: true, cacheWrite: true },
      })],
      [quality("current-model")],
      { cacheWriteTokensPerWorkload: { "workload-1": 1_000 } },
    );
    const workload = result.workloads[0];
    const leverSavings = Object.values(workload.savings).reduce((sum, value) => sum + value, 0);

    expect(result.reconciliation.status).toBe("passed");
    expect(result.reconciliation.savingsCheckDifferenceUsd).toBe(0);
    expect(result.reconciliation.totalLeverSavingsUsd).toBeCloseTo(
      (result.reconciliation.aggregateBaselineUsd ?? 0)
        - (result.reconciliation.aggregateOptimizedUsd ?? 0),
      2,
    );
    expect(leverSavings).toBeGreaterThan(0);
  });

  it("reconciles four small workloads using unrounded internal totals", () => {
    const workloads = Array.from({ length: 4 }, (_, index) => ({
      ...baseWorkload,
      id: `small-workload-${index + 1}`,
      monthlyRequests: 1,
      averageInputTokens: 200,
      averageOutputTokens: 200,
    }));
    const result = calculateCostEngine({
      workloads,
      pricingCatalogue: [pricing("current-model")],
      qualityTiers: [quality("current-model")],
    });
    const rawBaselinePerWorkload = (200 * 10 + 200 * 10) / 1_000_000;

    expect(result.workloads.every((workload) => workload.stageCosts.baseline === 0)).toBe(true);
    expect(rawBaselinePerWorkload).toBe(0.004);
    expect(rawBaselinePerWorkload * workloads.length).toBe(0.016);
    expect(result.reconciliation.aggregateBaselineUsd).toBe(0.02);
    expect(result.reconciliation.status).toBe("passed");
    expect(result.reconciliation.baselineCheckDifferenceUsd).toBe(0);
    expect(result.totals.currentMonthlyUsd).toBe(0.02);
  });

  it("rejects invalid workload numbers and excludes missing baseline pricing", () => {
    expect(() => calculate({ eligibleRequests: 1_001 })).toThrow(/eligibleRequests cannot exceed/);

    const result = calculate(
      { modelId: "missing-model" },
      [],
      [],
    );
    expect(result.totals.excludedWorkloadCount).toBe(1);
    expect(result.workloads[0].exclusions[0].code).toBe("baseline-pricing-unverified");
  });
});
