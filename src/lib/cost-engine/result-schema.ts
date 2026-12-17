import { z } from "zod";
import type { CostEngineResult } from "@/lib/cost-engine";

const CostExclusionSchema = z.object({
  code: z.enum([
    "baseline-pricing-unverified",
    "primary-pricing-unverified",
    "quality-tier-unavailable",
    "cache-disabled",
    "batch-disabled",
    "routing-disabled",
  ]),
  message: z.string(),
  stage: z.enum(["baseline", "downgrade", "routing", "caching", "batch", "meterline"]),
});

const StageCostsSchema = z.object({
  baseline: z.number().finite().nonnegative().nullable(),
  postDowngrade: z.number().finite().nonnegative().nullable(),
  postRouting: z.number().finite().nonnegative().nullable(),
  postCaching: z.number().finite().nonnegative().nullable(),
  postBatch: z.number().finite().nonnegative().nullable(),
  optimized: z.number().finite().nonnegative().nullable(),
});

const LeverSavingsSchema = z.object({
  downgrade: z.number().finite(),
  routing: z.number().finite(),
  caching: z.number().finite(),
  batch: z.number().finite(),
  meterline: z.number().finite(),
});

const WorkloadCostResultSchema = z.object({
  workloadId: z.string(),
  currentModelId: z.string(),
  primaryModelId: z.string().nullable(),
  routingModelId: z.string().nullable(),
  includedInTotals: z.boolean(),
  stageCosts: StageCostsSchema,
  savings: LeverSavingsSchema,
  exclusions: z.array(CostExclusionSchema),
  assumptions: z.array(z.string()),
});

const ReconciliationSchema = z.object({
  differenceUsd: z.number().finite(),
  toleranceUsd: z.number().finite().nonnegative(),
  withinTolerance: z.boolean(),
  status: z.enum(["passed", "failed"]),
  failureReason: z.string().nullable(),
  aggregateBaselineUsd: z.number().finite(),
  aggregateOptimizedUsd: z.number().finite(),
  totalLeverSavingsUsd: z.number().finite(),
  baselineCheckDifferenceUsd: z.number().finite(),
  optimizedCheckDifferenceUsd: z.number().finite(),
  savingsCheckDifferenceUsd: z.number().finite(),
});

export const CostEngineResultSchema = z.object({
  workloads: z.array(WorkloadCostResultSchema),
  totals: z.object({
    currentMonthlyUsd: z.number().finite().nonnegative(),
    optimizedMonthlyUsd: z.number().finite().nonnegative(),
    monthlySavingsUsd: z.number().finite(),
    annualSavingsUsd: z.number().finite(),
    includedWorkloadCount: z.number().int().nonnegative(),
    excludedWorkloadCount: z.number().int().nonnegative(),
  }),
  exclusions: z.array(CostExclusionSchema.extend({ workloadId: z.string() })),
  assumptions: z.array(z.string()),
  reconciliation: ReconciliationSchema,
}) satisfies z.ZodType<CostEngineResult>;
