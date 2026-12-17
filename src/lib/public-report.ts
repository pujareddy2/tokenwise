import { z } from "zod";
import { CostEngineResultSchema } from "@/lib/cost-engine/result-schema";
import { VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { MODELS_BY_PROVIDER, PROVIDERS, TASK_TYPES, WorkloadLinesSchema } from "@/lib/workload";

const SavedReportSnapshotSchema = z.object({
  id: z.string().uuid(),
  created_at: z.string().datetime({ offset: true }),
  workload_input: WorkloadLinesSchema,
  cost_result: CostEngineResultSchema,
});

const PublicModelSchema = z.object({
  provider: z.enum(PROVIDERS),
  name: z.string().min(1),
  qualityTier: z.enum(["frontier", "mid", "small"]).nullable(),
}).strict();

const PublicWorkloadSchema = z.object({
  taskType: z.enum(TASK_TYPES),
  currentModel: PublicModelSchema,
  recommendedModel: PublicModelSchema.nullable(),
  routingModel: PublicModelSchema.nullable(),
  currentMonthlyUsd: z.number().finite().nonnegative().nullable(),
  optimizedMonthlyUsd: z.number().finite().nonnegative().nullable(),
  savingsMonthlyUsd: z.number().finite().nullable(),
}).strict();

export const PublicReportSchema = z.object({
  reportId: z.string().uuid(),
  createdAt: z.string().datetime({ offset: true }),
  totals: z.object({
    currentMonthlyUsd: z.number().finite().nonnegative(),
    optimizedMonthlyUsd: z.number().finite().nonnegative(),
    monthlySavingsUsd: z.number().finite(),
    annualSavingsUsd: z.number().finite(),
  }).strict(),
  workloads: z.array(PublicWorkloadSchema),
  optimizationContributions: z.object({
    downgradeUsd: z.number().finite(),
    routingUsd: z.number().finite(),
    cachingUsd: z.number().finite(),
    batchUsd: z.number().finite(),
    meterlineUsd: z.number().finite(),
  }).strict(),
  assumptions: z.array(z.string()),
  disclaimer: z.string(),
}).strict();

export type PublicReport = z.infer<typeof PublicReportSchema>;

const PUBLIC_ASSUMPTIONS = [
  "Pricing uses the verified catalogue available when this report was created; prices and promotional rates may change or expire.",
  "Model eligibility is limited to verified task-specific quality tiers; unsupported models or capabilities may be excluded.",
  "Routing traffic shares are assumptions, not measured request classifications.",
  "The Meterline discount, when applicable, is modeled once and is already included in optimized spend.",
];

const PUBLIC_DISCLAIMER = "This is an estimate based on the workload inputs and verified pricing catalogue available at report creation. It is not a quote, guarantee, or measured outcome.";

function findModel(modelId: string, preferredProvider?: (typeof PROVIDERS)[number]) {
  const providers = preferredProvider ? [preferredProvider] : PROVIDERS;
  for (const provider of providers) {
    const model = MODELS_BY_PROVIDER[provider].find((candidate) => candidate.id === modelId);
    if (model) {
      return { provider, name: model.name };
    }
  }
  return null;
}

function qualityTierFor(modelId: string, taskType: (typeof TASK_TYPES)[number]) {
  return VERIFIED_QUALITY_TIERS.find((record) => record.modelId === modelId
    && record.taskType === taskType
    && record.verified
    && !record.provisional)?.tier ?? null;
}

export function serializePublicReport(input: unknown): PublicReport | null {
  const parsed = SavedReportSnapshotSchema.safeParse(input);
  if (!parsed.success || parsed.data.workload_input.length !== parsed.data.cost_result.workloads.length) return null;

  const workloadRows = parsed.data.workload_input.map((line, index) => {
    const cost = parsed.data.cost_result.workloads[index];
    if (!cost || cost.workloadId !== line.id || cost.currentModelId !== line.modelId) return null;

    const currentModel = findModel(line.modelId, line.provider);
    const primaryModelId = cost.primaryModelId;
    const routingModelId = cost.routingModelId;
    const primaryModel = primaryModelId ? findModel(primaryModelId) : null;
    const routingModel = routingModelId ? findModel(routingModelId) : null;
    if (!currentModel) return null;

    const totalSavings = cost.includedInTotals
      ? Object.values(cost.savings).reduce((total, value) => total + value, 0)
      : null;
    return {
      taskType: line.taskType,
      currentModel: {
        ...currentModel,
        qualityTier: qualityTierFor(line.modelId, line.taskType),
      },
      recommendedModel: primaryModelId && primaryModel && primaryModelId !== line.modelId
        ? { ...primaryModel, qualityTier: qualityTierFor(primaryModelId, line.taskType) }
        : null,
      routingModel: routingModelId && routingModel
        ? { ...routingModel, qualityTier: qualityTierFor(routingModelId, line.taskType) }
        : null,
      currentMonthlyUsd: cost.stageCosts.baseline,
      optimizedMonthlyUsd: cost.stageCosts.optimized,
      savingsMonthlyUsd: totalSavings,
    };
  });
  if (workloadRows.some((row) => row === null)) return null;
  const safeWorkloads = workloadRows.filter((row): row is NonNullable<typeof row> => row !== null);

  const costResult = parsed.data.cost_result;
  const publicReport = {
    reportId: parsed.data.id,
    createdAt: parsed.data.created_at,
    totals: {
      currentMonthlyUsd: costResult.totals.currentMonthlyUsd,
      optimizedMonthlyUsd: costResult.totals.optimizedMonthlyUsd,
      monthlySavingsUsd: costResult.totals.monthlySavingsUsd,
      annualSavingsUsd: costResult.totals.annualSavingsUsd,
    },
    workloads: safeWorkloads,
    optimizationContributions: {
      downgradeUsd: costResult.workloads.reduce((total, row) => total + row.savings.downgrade, 0),
      routingUsd: costResult.workloads.reduce((total, row) => total + row.savings.routing, 0),
      cachingUsd: costResult.workloads.reduce((total, row) => total + row.savings.caching, 0),
      batchUsd: costResult.workloads.reduce((total, row) => total + row.savings.batch, 0),
      meterlineUsd: costResult.workloads.reduce((total, row) => total + row.savings.meterline, 0),
    },
    assumptions: PUBLIC_ASSUMPTIONS,
    disclaimer: PUBLIC_DISCLAIMER,
  };
  const publicParse = PublicReportSchema.safeParse(publicReport);
  return publicParse.success ? publicParse.data : null;
}
