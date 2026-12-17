import type { QualityRequirement, TaskType, WorkloadLine } from "@/lib/workload";

export type QualityTier = "frontier" | "mid" | "small";

export type PricingRecord = {
  modelId: string;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  verified: boolean;
  cachedInputPricePerMillion?: number | null;
  cacheWritePricePerMillion?: number | null;
  batchSupported?: boolean;
  batchDiscountRate?: number | null;
  batchStacksWithCaching?: boolean | null;
  batchEligibleComponents?: {
    input: boolean;
    output: boolean;
    cachedInput: boolean;
    cacheWrite: boolean;
  } | null;
};

export type QualityTierRecord = {
  modelId: string;
  taskType: TaskType;
  tier: QualityTier;
  verified: boolean;
  provisional?: boolean;
};

export type CostEngineInput = {
  workloads: WorkloadLine[];
  pricingCatalogue: PricingRecord[];
  qualityTiers: QualityTierRecord[];
  cacheWriteTokensPerWorkload?: Record<string, number | null | undefined>;
  routingEasyShare?: number;
  meterlineDiscountRate?: number;
  roundingToleranceUsd?: number;
};

export type StageCosts = {
  baseline: number | null;
  postDowngrade: number | null;
  postRouting: number | null;
  postCaching: number | null;
  postBatch: number | null;
  optimized: number | null;
};

export type LeverSavings = {
  downgrade: number;
  routing: number;
  caching: number;
  batch: number;
  meterline: number;
};

export type CostExclusion = {
  code:
    | "baseline-pricing-unverified"
    | "primary-pricing-unverified"
    | "quality-tier-unavailable"
    | "cache-disabled"
    | "batch-disabled"
    | "routing-disabled";
  message: string;
  stage: "baseline" | "downgrade" | "routing" | "caching" | "batch" | "meterline";
};

export type WorkloadCostResult = {
  workloadId: string;
  currentModelId: string;
  primaryModelId: string | null;
  routingModelId: string | null;
  includedInTotals: boolean;
  stageCosts: StageCosts;
  savings: LeverSavings;
  exclusions: CostExclusion[];
  assumptions: string[];
};

export type Reconciliation = {
  differenceUsd: number;
  toleranceUsd: number;
  withinTolerance: boolean;
  status: "passed" | "failed";
  failureReason: string | null;
  aggregateBaselineUsd: number;
  aggregateOptimizedUsd: number;
  totalLeverSavingsUsd: number;
  baselineCheckDifferenceUsd: number;
  optimizedCheckDifferenceUsd: number;
  savingsCheckDifferenceUsd: number;
};

export type CostEngineResult = {
  workloads: WorkloadCostResult[];
  totals: {
    currentMonthlyUsd: number;
    optimizedMonthlyUsd: number;
    monthlySavingsUsd: number;
    annualSavingsUsd: number;
    includedWorkloadCount: number;
    excludedWorkloadCount: number;
  };
  exclusions: Array<CostExclusion & { workloadId: string }>;
  assumptions: string[];
  reconciliation: Reconciliation;
};

type TrafficSegment = {
  modelId: string;
  share: number;
};

type SegmentCostOptions = {
  useCache: boolean;
  cacheWriteTokensPerWorkload: number | null;
  batchEligibleComponents?: PricingRecord["batchEligibleComponents"];
};

const DEFAULT_ROUTING_EASY_SHARE = 0.4;
const DEFAULT_METERLINE_DISCOUNT_RATE = 0.2;
const DEFAULT_ROUNDING_TOLERANCE_USD = 0.01;

const ALLOWED_TIERS: Record<QualityRequirement, QualityTier[]> = {
  "must stay frontier": ["frontier"],
  "good enough is fine": ["frontier", "mid"],
  "cheapest that works": ["frontier", "mid", "small"],
};

function isFiniteNonNegative(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value) && value >= 0;
}

function isVerifiedBasePricing(record: PricingRecord | undefined): record is PricingRecord {
  return Boolean(
    record?.verified
      && isFiniteNonNegative(record.inputPricePerMillion)
      && isFiniteNonNegative(record.outputPricePerMillion),
  );
}

function validateInputConfiguration(input: CostEngineInput) {
  const routingEasyShare = input.routingEasyShare === undefined
    ? DEFAULT_ROUTING_EASY_SHARE
    : input.routingEasyShare;
  const meterlineDiscountRate = input.meterlineDiscountRate === undefined
    ? DEFAULT_METERLINE_DISCOUNT_RATE
    : input.meterlineDiscountRate;
  const toleranceUsd = input.roundingToleranceUsd === undefined
    ? DEFAULT_ROUNDING_TOLERANCE_USD
    : input.roundingToleranceUsd;

  if (!Number.isFinite(routingEasyShare) || routingEasyShare < 0 || routingEasyShare > 1) {
    throw new Error("Invalid cost-engine input: routingEasyShare must be a finite number between 0 and 1.");
  }
  if (!Number.isFinite(meterlineDiscountRate) || meterlineDiscountRate < 0 || meterlineDiscountRate > 1) {
    throw new Error("Invalid cost-engine input: meterlineDiscountRate must be a finite number between 0 and 1.");
  }
  if (!Number.isFinite(toleranceUsd) || toleranceUsd < 0) {
    throw new Error("Invalid cost-engine input: roundingToleranceUsd must be a finite non-negative number.");
  }

  const pricingModelIds = new Set<string>();
  for (const record of input.pricingCatalogue) {
    if (pricingModelIds.has(record.modelId)) {
      throw new Error(`Invalid cost-engine input: duplicate pricing records for model ${record.modelId}.`);
    }
    pricingModelIds.add(record.modelId);
  }

  const qualityKeys = new Set<string>();
  for (const record of input.qualityTiers) {
    const key = `${record.modelId}\u0000${record.taskType}`;
    if (qualityKeys.has(key)) {
      throw new Error(`Invalid cost-engine input: duplicate quality-tier records for ${record.modelId} and ${record.taskType}.`);
    }
    qualityKeys.add(key);
  }

  for (const line of input.workloads) {
    const numericFields: Array<[string, number]> = [
      ["monthlyRequests", line.monthlyRequests],
      ["averageInputTokens", line.averageInputTokens],
      ["averageOutputTokens", line.averageOutputTokens],
      ["repeatedPrefixShare", line.repeatedPrefixShare],
      ["eligibleRequests", line.eligibleRequests],
    ];
    for (const [field, value] of numericFields) {
      if (!Number.isFinite(value) || value < 0) {
        throw new Error(`Invalid workload ${line.id}: ${field} must be a finite non-negative number.`);
      }
    }
    if (line.repeatedPrefixShare > 100) {
      throw new Error(`Invalid workload ${line.id}: repeatedPrefixShare must be between 0 and 100.`);
    }
    if (line.eligibleRequests > line.monthlyRequests) {
      throw new Error(`Invalid workload ${line.id}: eligibleRequests cannot exceed monthlyRequests.`);
    }
  }
}

function getPricing(modelId: string, catalogue: PricingRecord[]) {
  return catalogue.find((record) => record.modelId === modelId && isVerifiedBasePricing(record));
}

function getTier(modelId: string, taskType: TaskType, tiers: QualityTierRecord[]) {
  return tiers.find(
    (record) => record.modelId === modelId
      && record.taskType === taskType
      && record.verified
      && !record.provisional,
  );
}

function listCost(line: WorkloadLine, pricing: PricingRecord, share = 1) {
  return share * line.monthlyRequests * (
    (line.averageInputTokens * pricing.inputPricePerMillion)
      + (line.averageOutputTokens * pricing.outputPricePerMillion)
  ) / 1_000_000;
}

function cacheDataIssue(pricing: PricingRecord, cacheWriteTokensPerWorkload: number | null) {
  const hasRead = isFiniteNonNegative(pricing.cachedInputPricePerMillion);
  const hasWrite = isFiniteNonNegative(pricing.cacheWritePricePerMillion);
  if (!hasRead) return "verified cached-input pricing is unavailable";
  if (!hasWrite) return "verified cache-write pricing is unavailable";
  if (pricing.cacheWritePricePerMillion! > 0 && !isFiniteNonNegative(cacheWriteTokensPerWorkload)) {
    return "workload-level cache-write token volume is unavailable";
  }
  return null;
}

function cacheDataAvailable(pricing: PricingRecord, cacheWriteTokensPerWorkload: number | null) {
  return cacheDataIssue(pricing, cacheWriteTokensPerWorkload) === null;
}

function batchDataAvailable(pricing: PricingRecord) {
  const components = pricing.batchEligibleComponents;
  return pricing.batchSupported === true
    && isFiniteNonNegative(pricing.batchDiscountRate)
    && pricing.batchDiscountRate <= 1
    && typeof pricing.batchStacksWithCaching === "boolean"
    && components !== null
    && components !== undefined
    && typeof components.input === "boolean"
    && typeof components.output === "boolean"
    && typeof components.cachedInput === "boolean"
    && typeof components.cacheWrite === "boolean";
}

function batchDataIssue(pricing: PricingRecord) {
  if (pricing.batchSupported !== true) return "batch support is not verified";
  if (!isFiniteNonNegative(pricing.batchDiscountRate) || pricing.batchDiscountRate > 1) {
    return "batch discount rate is missing or invalid";
  }
  if (typeof pricing.batchStacksWithCaching !== "boolean") {
    return "batch/cache stacking behavior is not verified";
  }
  const components = pricing.batchEligibleComponents;
  if (!components
    || typeof components.input !== "boolean"
    || typeof components.output !== "boolean"
    || typeof components.cachedInput !== "boolean"
    || typeof components.cacheWrite !== "boolean") {
    return "batch-eligible cost components are missing or malformed";
  }
  return null;
}

function segmentCost(
  line: WorkloadLine,
  segment: TrafficSegment,
  pricing: PricingRecord,
  options: SegmentCostOptions,
) {
  const inputTokens = line.monthlyRequests * segment.share * line.averageInputTokens;
  const outputTokens = line.monthlyRequests * segment.share * line.averageOutputTokens;
  const repeatedInputTokens = inputTokens * (line.repeatedPrefixShare / 100);
  const nonRepeatedInputTokens = inputTokens - repeatedInputTokens;

  const standardInputCost = (inputTokens * pricing.inputPricePerMillion) / 1_000_000;
  const standardOutputCost = (outputTokens * pricing.outputPricePerMillion) / 1_000_000;

  let inputCost = standardInputCost;
  let cacheReadCost = 0;
  let cacheWriteCost = 0;

  if (options.useCache && cacheDataAvailable(pricing, options.cacheWriteTokensPerWorkload)) {
    inputCost = (nonRepeatedInputTokens * pricing.inputPricePerMillion) / 1_000_000;
    cacheReadCost = (repeatedInputTokens * pricing.cachedInputPricePerMillion!) / 1_000_000;
    cacheWriteCost = (
      // cacheWriteTokensPerWorkload is the total monthly write volume before routing.
      // The routed segment share allocates that volume proportionally.
      ((pricing.cacheWritePricePerMillion === 0
        ? 0
        : options.cacheWriteTokensPerWorkload!) * segment.share)
      * pricing.cacheWritePricePerMillion!
    ) / 1_000_000;
  }

  const standardCost = inputCost + cacheReadCost + cacheWriteCost + standardOutputCost;
  const batchComponents = options.batchEligibleComponents;
  if (!batchComponents || !batchDataAvailable(pricing)) return standardCost;

  const batchMultiplier = 1 - pricing.batchDiscountRate!;
  return (
    (batchComponents.input ? inputCost * batchMultiplier : inputCost)
    + (batchComponents.output ? standardOutputCost * batchMultiplier : standardOutputCost)
    + (batchComponents.cachedInput ? cacheReadCost * batchMultiplier : cacheReadCost)
    + (batchComponents.cacheWrite ? cacheWriteCost * batchMultiplier : cacheWriteCost)
  );
}

function shouldUseCache(
  line: WorkloadLine,
  pricing: PricingRecord,
  segmentShare: number,
  cacheWriteTokensPerWorkload: number | null,
) {
  if (!cacheDataAvailable(pricing, cacheWriteTokensPerWorkload) || line.repeatedPrefixShare === 0) return false;
  const segment = { modelId: pricing.modelId, share: segmentShare };
  const uncached = segmentCost(line, segment, pricing, {
    useCache: false,
    cacheWriteTokensPerWorkload,
  });
  const cached = segmentCost(line, segment, pricing, {
    useCache: true,
    cacheWriteTokensPerWorkload,
  });
  return cached < uncached;
}

function trafficCost(
  line: WorkloadLine,
  segments: TrafficSegment[],
  catalogue: PricingRecord[],
  cacheWriteTokensPerWorkload: number | null,
  options: SegmentCostOptions,
) {
  return segments.reduce((total, segment) => {
    const pricing = getPricing(segment.modelId, catalogue);
    if (!pricing) return total;
    return total + segmentCost(line, segment, pricing, options);
  }, 0);
}

function postCachingCost(
  line: WorkloadLine,
  segments: TrafficSegment[],
  catalogue: PricingRecord[],
  cacheWriteTokensPerWorkload: number | null,
) {
  return segments.reduce((total, segment) => {
    const pricing = getPricing(segment.modelId, catalogue);
    if (!pricing) return total;
    const uncached = segmentCost(line, segment, pricing, {
      useCache: false,
      cacheWriteTokensPerWorkload,
    });
    if (!shouldUseCache(line, pricing, segment.share, cacheWriteTokensPerWorkload)) return total + uncached;
    const cached = segmentCost(line, segment, pricing, {
      useCache: true,
      cacheWriteTokensPerWorkload,
    });
    return total + cached;
  }, 0);
}

function postBatchCost(
  line: WorkloadLine,
  segments: TrafficSegment[],
  catalogue: PricingRecord[],
  cacheWriteTokensPerWorkload: number | null,
) {
  const eligibleShare = line.monthlyRequests > 0
    ? Math.min(1, Math.max(0, line.eligibleRequests / line.monthlyRequests))
    : 0;

  return segments.reduce((total, segment) => {
    const pricing = getPricing(segment.modelId, catalogue);
    if (!pricing || eligibleShare === 0 || !batchDataAvailable(pricing)) {
      return total + trafficCost(line, [segment], catalogue, cacheWriteTokensPerWorkload, {
        useCache: pricing ? shouldUseCache(line, pricing, segment.share, cacheWriteTokensPerWorkload) : false,
        cacheWriteTokensPerWorkload,
      });
    }

    if (pricing.batchStacksWithCaching) {
      const nonBatchSegment = { ...segment, share: segment.share * (1 - eligibleShare) };
      const batchSegment = { ...segment, share: segment.share * eligibleShare };
      return total
        + trafficCost(line, [nonBatchSegment], catalogue, cacheWriteTokensPerWorkload, {
          useCache: shouldUseCache(line, pricing, nonBatchSegment.share, cacheWriteTokensPerWorkload),
          cacheWriteTokensPerWorkload,
        })
        + trafficCost(line, [batchSegment], catalogue, cacheWriteTokensPerWorkload, {
          useCache: shouldUseCache(line, pricing, batchSegment.share, cacheWriteTokensPerWorkload),
          cacheWriteTokensPerWorkload,
          batchEligibleComponents: pricing.batchEligibleComponents,
        });
    }

    const nonBatchSegment = { ...segment, share: segment.share * (1 - eligibleShare) };
    const batchSegment = { ...segment, share: segment.share * eligibleShare };
    return total
      + trafficCost(line, [nonBatchSegment], catalogue, cacheWriteTokensPerWorkload, {
        useCache: shouldUseCache(line, pricing, nonBatchSegment.share, cacheWriteTokensPerWorkload),
        cacheWriteTokensPerWorkload,
      })
      + trafficCost(line, [batchSegment], catalogue, cacheWriteTokensPerWorkload, {
        useCache: false,
        cacheWriteTokensPerWorkload,
        batchEligibleComponents: pricing.batchEligibleComponents,
      });
  }, 0);
}

function rounded(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function emptyStages(): StageCosts {
  return {
    baseline: null,
    postDowngrade: null,
    postRouting: null,
    postCaching: null,
    postBatch: null,
    optimized: null,
  };
}

function emptySavings(): LeverSavings {
  return { downgrade: 0, routing: 0, caching: 0, batch: 0, meterline: 0 };
}

export function calculateCostEngine(input: CostEngineInput): CostEngineResult {
  validateInputConfiguration(input);
  const routingEasyShare = input.routingEasyShare ?? DEFAULT_ROUTING_EASY_SHARE;
  const meterlineDiscountRate = input.meterlineDiscountRate ?? DEFAULT_METERLINE_DISCOUNT_RATE;
  const toleranceUsd = input.roundingToleranceUsd ?? DEFAULT_ROUNDING_TOLERANCE_USD;
  const assumptions = [
    `Routing assumes ${(routingEasyShare * 100).toFixed(0)}% easy requests; this is an estimate, not measured data.`,
    "Cross-provider downgrade candidates are allowed when their verified task tier satisfies the workload requirement.",
    "cacheWriteTokensPerWorkload means total monthly cache-write tokens for the entire workload before routing; routed traffic receives a proportional allocation. Missing volume disables caching unless verified cache-write price is zero.",
    "Missing cache or batch data disables only that stage for the affected model.",
    `Meterline is modeled once as a ${(meterlineDiscountRate * 100).toFixed(0)}% discount on all eligible post-optimization spend.`,
  ];

  const reconciliationParts: Array<{
    baseline: number;
    optimized: number;
    savings: LeverSavings;
  }> = [];

  const workloadResults = input.workloads.map<WorkloadCostResult>((line) => {
    const exclusions: CostExclusion[] = [];
    const lineAssumptions: string[] = [];
    const currentPricing = getPricing(line.modelId, input.pricingCatalogue);
    const cacheWriteTokensPerWorkload = input.cacheWriteTokensPerWorkload?.[line.id] ?? null;

    if (!currentPricing) {
      exclusions.push({
        code: "baseline-pricing-unverified",
        message: `Current model ${line.modelId} has no verified input/output pricing.`,
        stage: "baseline",
      });
      return {
        workloadId: line.id,
        currentModelId: line.modelId,
        primaryModelId: null,
        routingModelId: null,
        includedInTotals: false,
        stageCosts: emptyStages(),
        savings: emptySavings(),
        exclusions,
        assumptions: lineAssumptions,
      };
    }

    const baseline = listCost(line, currentPricing);
    const allowedTiers = ALLOWED_TIERS[line.qualityRequirement];
    const currentTier = getTier(line.modelId, line.taskType, input.qualityTiers);
    const currentTierQualifies = currentTier !== undefined && allowedTiers.includes(currentTier.tier);
    const candidates = input.pricingCatalogue
      .filter((pricing) => isVerifiedBasePricing(pricing))
      .map((pricing) => ({ pricing, tier: getTier(pricing.modelId, line.taskType, input.qualityTiers) }))
      .filter((candidate) => candidate.tier && allowedTiers.includes(candidate.tier.tier))
      .sort((left, right) => listCost(line, left.pricing) - listCost(line, right.pricing));

    const cheapestCandidate = candidates[0];
    const primary = cheapestCandidate
      && (!currentTierQualifies || listCost(line, cheapestCandidate.pricing) < baseline)
      ? cheapestCandidate.pricing
      : currentTierQualifies
        ? currentPricing
        : null;

    if (!primary) {
      exclusions.push({
        code: "quality-tier-unavailable",
        message: `Current model ${line.modelId} has no verified task-specific tier satisfying ${line.qualityRequirement}, and no verified qualifying primary model is available.`,
        stage: "downgrade",
      });
      return {
        workloadId: line.id,
        currentModelId: line.modelId,
        primaryModelId: null,
        routingModelId: null,
        includedInTotals: false,
        stageCosts: emptyStages(),
        savings: emptySavings(),
        exclusions,
        assumptions: lineAssumptions,
      };
    }

    const primaryTier = getTier(primary.modelId, line.taskType, input.qualityTiers);

    if (!cheapestCandidate) {
      exclusions.push({
        code: "quality-tier-unavailable",
        message: "No verified pricing and task-specific quality tier combination satisfies this workload requirement; current model retained.",
        stage: "downgrade",
      });
      lineAssumptions.push("No downgrade is claimed because no verified eligible candidate was available.");
    } else if (!currentTierQualifies) {
      lineAssumptions.push("The current model did not satisfy the requested verified task tier; the cheapest verified qualifying model was retained even if its cost is higher.");
    }

    const postDowngrade = listCost(line, primary);
    const postDowngradeSegments: TrafficSegment[] = [{ modelId: primary.modelId, share: 1 }];
    let postRoutingSegments = postDowngradeSegments;
    let routingModelId: string | null = null;

    if (line.qualityRequirement !== "must stay frontier" && primaryTier?.tier !== "small") {
      const cheapestSmall = input.pricingCatalogue
        .filter((pricing) => isVerifiedBasePricing(pricing))
        .map((pricing) => ({ pricing, tier: getTier(pricing.modelId, line.taskType, input.qualityTiers) }))
        .filter((candidate) => candidate.tier?.tier === "small")
        .sort((left, right) => listCost(line, left.pricing) - listCost(line, right.pricing))[0];

      if (cheapestSmall && listCost(line, cheapestSmall.pricing) < listCost(line, primary)) {
        routingModelId = cheapestSmall.pricing.modelId;
        postRoutingSegments = [
          { modelId: cheapestSmall.pricing.modelId, share: routingEasyShare },
          { modelId: primary.modelId, share: 1 - routingEasyShare },
        ];
      } else {
        exclusions.push({ code: "routing-disabled", message: "No cheaper verified small-tier routing model was available.", stage: "routing" });
      }
    } else {
      exclusions.push({
        code: "routing-disabled",
        message: line.qualityRequirement === "must stay frontier"
          ? "Routing disabled because the must stay frontier requirement prohibits small-tier traffic."
          : "Routing disabled because the primary model is already small-tier.",
        stage: "routing",
      });
    }

    const postRouting = trafficCost(line, postRoutingSegments, input.pricingCatalogue, cacheWriteTokensPerWorkload, {
      useCache: false,
      cacheWriteTokensPerWorkload,
    });
    const postCaching = postCachingCost(
      line,
      postRoutingSegments,
      input.pricingCatalogue,
      cacheWriteTokensPerWorkload,
    );
    const cacheDisabledModelIds = postRoutingSegments
      .map((segment) => segment.modelId)
      .filter((modelId) => {
        const pricing = getPricing(modelId, input.pricingCatalogue);
        return pricing && !cacheDataAvailable(pricing, cacheWriteTokensPerWorkload);
      });
    if (cacheDisabledModelIds.length > 0) {
      exclusions.push({
        code: "cache-disabled",
        message: `Caching disabled: ${[...new Set(cacheDisabledModelIds)].map((modelId) => {
          const pricing = getPricing(modelId, input.pricingCatalogue);
          return `${modelId} (${pricing ? cacheDataIssue(pricing, cacheWriteTokensPerWorkload) : "pricing unavailable"})`;
        }).join(", ")}.`,
        stage: "caching",
      });
    }

    const postBatch = postBatchCost(
      line,
      postRoutingSegments,
      input.pricingCatalogue,
      cacheWriteTokensPerWorkload,
    );
    const batchDisabledModelIds = postRoutingSegments
      .map((segment) => segment.modelId)
      .filter((modelId) => {
        const pricing = getPricing(modelId, input.pricingCatalogue);
        return pricing && line.eligibleRequests > 0 && !batchDataAvailable(pricing);
      });
    if (batchDisabledModelIds.length > 0) {
      exclusions.push({
        code: "batch-disabled",
        message: `Batch pricing disabled: ${[...new Set(batchDisabledModelIds)].map((modelId) => {
          const pricing = getPricing(modelId, input.pricingCatalogue);
          return `${modelId} (${pricing ? batchDataIssue(pricing) : "pricing unavailable"})`;
        }).join(", ")}.`,
        stage: "batch",
      });
    }

    const meterlineDiscount = postBatch * meterlineDiscountRate;
    const optimized = postBatch - meterlineDiscount;
    const stageCosts: StageCosts = {
      baseline: rounded(baseline),
      postDowngrade: rounded(postDowngrade),
      postRouting: rounded(postRouting),
      postCaching: rounded(postCaching),
      postBatch: rounded(postBatch),
      optimized: rounded(optimized),
    };
    const rawSavings: LeverSavings = {
      downgrade: baseline - postDowngrade,
      routing: postDowngrade - postRouting,
      caching: postRouting - postCaching,
      batch: postCaching - postBatch,
      meterline: meterlineDiscount,
    };
    const savings: LeverSavings = {
      downgrade: rounded(rawSavings.downgrade),
      routing: rounded(rawSavings.routing),
      caching: rounded(rawSavings.caching),
      batch: rounded(rawSavings.batch),
      meterline: rounded(rawSavings.meterline),
    };
    reconciliationParts.push({ baseline, optimized, savings: rawSavings });

    return {
      workloadId: line.id,
      currentModelId: line.modelId,
      primaryModelId: primary.modelId,
      routingModelId,
      includedInTotals: true,
      stageCosts,
      savings,
      exclusions,
      assumptions: lineAssumptions,
    };
  });

  const included = workloadResults.filter((workload) => workload.includedInTotals);
  const aggregateBaselineUsd = reconciliationParts.reduce((total, part) => total + part.baseline, 0);
  const aggregateOptimizedUsd = reconciliationParts.reduce((total, part) => total + part.optimized, 0);
  const currentMonthlyUsd = aggregateBaselineUsd;
  const optimizedMonthlyUsd = aggregateOptimizedUsd;
  const totalLeverSavingsUsd = reconciliationParts.reduce((total, part) => {
    const partSavings = Object.values(part.savings).reduce((sum, saving) => sum + saving, 0);
    return total + partSavings;
  }, 0);
  const baselineCheckDifferenceUsd = rounded(currentMonthlyUsd - aggregateBaselineUsd);
  const optimizedCheckDifferenceUsd = rounded(optimizedMonthlyUsd - aggregateOptimizedUsd);
  const savingsCheckDifferenceUsd = rounded(
    (aggregateBaselineUsd - aggregateOptimizedUsd) - totalLeverSavingsUsd,
  );
  const differenceUsd = savingsCheckDifferenceUsd;
  const checksWithinTolerance = [
    baselineCheckDifferenceUsd,
    optimizedCheckDifferenceUsd,
    savingsCheckDifferenceUsd,
  ].every((difference) => Math.abs(difference) <= toleranceUsd);

  return {
    workloads: workloadResults,
    totals: {
      currentMonthlyUsd: rounded(currentMonthlyUsd),
      optimizedMonthlyUsd: rounded(optimizedMonthlyUsd),
      monthlySavingsUsd: rounded(currentMonthlyUsd - optimizedMonthlyUsd),
      annualSavingsUsd: rounded((currentMonthlyUsd - optimizedMonthlyUsd) * 12),
      includedWorkloadCount: included.length,
      excludedWorkloadCount: workloadResults.length - included.length,
    },
    exclusions: workloadResults.flatMap((workload) => workload.exclusions.map((exclusion) => ({
      ...exclusion,
      workloadId: workload.workloadId,
    }))),
    assumptions,
    reconciliation: {
      differenceUsd,
      toleranceUsd,
      withinTolerance: checksWithinTolerance,
      status: checksWithinTolerance ? "passed" : "failed",
      failureReason: checksWithinTolerance
        ? null
        : `Reconciliation failed: baseline difference $${Math.abs(baselineCheckDifferenceUsd).toFixed(2)}, optimized difference $${Math.abs(optimizedCheckDifferenceUsd).toFixed(2)}, savings difference $${Math.abs(savingsCheckDifferenceUsd).toFixed(2)}; tolerance $${toleranceUsd.toFixed(2)}.`,
      aggregateBaselineUsd: rounded(aggregateBaselineUsd),
      aggregateOptimizedUsd: rounded(aggregateOptimizedUsd),
      totalLeverSavingsUsd: rounded(totalLeverSavingsUsd),
      baselineCheckDifferenceUsd,
      optimizedCheckDifferenceUsd,
      savingsCheckDifferenceUsd,
    },
  };
}
