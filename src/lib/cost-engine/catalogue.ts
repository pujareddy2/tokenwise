import type { PricingRecord, QualityTierRecord } from "@/lib/cost-engine";
import { TASK_TYPES, type TaskType } from "@/lib/workload";

// Only records marked Verified Official in research/model-catalogue.csv and
// explicitly tiered without provisional/review-only placement in MODEL_TIERS.md
// are authoritative here. Other catalogue models remain visible in the form,
// but the engine excludes them until their data is verified.
export const VERIFIED_PRICING_CATALOGUE: PricingRecord[] = [
  { modelId: "gpt-6.2-sol", inputPricePerMillion: 2, outputPricePerMillion: 10, verified: true, cachedInputPricePerMillion: 0.1, cacheWritePricePerMillion: null, batchSupported: true, batchDiscountRate: 0.5, batchStacksWithCaching: null },
  { modelId: "claude-opus-5-5", inputPricePerMillion: 4, outputPricePerMillion: 20, verified: true, cachedInputPricePerMillion: 0.2, cacheWritePricePerMillion: null, batchSupported: true, batchDiscountRate: 0.5, batchStacksWithCaching: true, batchEligibleComponents: { input: true, output: true, cachedInput: false, cacheWrite: false } },
  { modelId: "claude-sonnet-5-5", inputPricePerMillion: 2, outputPricePerMillion: 10, verified: true, cachedInputPricePerMillion: 0.1, cacheWritePricePerMillion: null, batchSupported: true, batchDiscountRate: 0.5, batchStacksWithCaching: true, batchEligibleComponents: { input: true, output: true, cachedInput: false, cacheWrite: false } },
  { modelId: "claude-haiku-5-5", inputPricePerMillion: 0.1, outputPricePerMillion: 0.5, verified: true, cachedInputPricePerMillion: 0.01, cacheWritePricePerMillion: null, batchSupported: true, batchDiscountRate: 0.5, batchStacksWithCaching: true, batchEligibleComponents: { input: true, output: true, cachedInput: false, cacheWrite: false } },
  { modelId: "gemini-3.8-flash", inputPricePerMillion: 0.75, outputPricePerMillion: 3.75, verified: true, cachedInputPricePerMillion: 0.075, cacheWritePricePerMillion: null, batchSupported: true, batchDiscountRate: 0.5, batchStacksWithCaching: null },
  { modelId: "deepseek-v4-pro", inputPricePerMillion: 0.66, outputPricePerMillion: 1.98, verified: true, cachedInputPricePerMillion: 0.022, cacheWritePricePerMillion: 0, batchSupported: false },
  { modelId: "deepseek-flash", inputPricePerMillion: 0.15, outputPricePerMillion: 0.6, verified: true, cachedInputPricePerMillion: 0.003, cacheWritePricePerMillion: 0, batchSupported: false },
];

const verifiedTierByModel: Record<string, QualityTierRecord["tier"]> = {
  "gpt-6.2-sol": "mid",
  "claude-opus-5-5": "frontier",
  "claude-sonnet-5-5": "mid",
};

export const VERIFIED_QUALITY_TIERS: QualityTierRecord[] = Object.entries(verifiedTierByModel).flatMap(([modelId, tier]) =>
  TASK_TYPES.map((taskType: TaskType) => ({ modelId, taskType, tier, verified: true })),
);

const GEMINI_PROMOTION_END_DATE = "2027-01-01";

export function getActivePricingCatalogue(asOf = new Date()): PricingRecord[] {
  const currentDate = asOf.toISOString().slice(0, 10);
  return VERIFIED_PRICING_CATALOGUE.filter(
    (record) => record.modelId !== "gemini-3.8-flash" || currentDate < GEMINI_PROMOTION_END_DATE,
  );
}
