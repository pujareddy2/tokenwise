import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { calculateCostEngine, type CostEngineResult, type PricingRecord, type QualityTierRecord } from "@/lib/cost-engine";
import { createDefaultWorkloadLine, type WorkloadLine } from "@/lib/workload";
import {
  INITIAL_RESULTS_STATE,
  ResultsDashboard,
  resultsExperienceReducer,
  type ResultsExperienceState,
} from "@/components/ResultsDashboard";

const workload: WorkloadLine = {
  ...createDefaultWorkloadLine("dashboard-workload"),
  modelId: "gpt-6.2-sol",
  monthlyRequests: 1_000,
  averageInputTokens: 1_000,
  averageOutputTokens: 500,
  repeatedPrefixShare: 50,
  eligibleRequests: 500,
};

function pricing(modelId: string, price: number): PricingRecord {
  return {
    modelId,
    inputPricePerMillion: price,
    outputPricePerMillion: price,
    verified: true,
    cachedInputPricePerMillion: price / 2,
    cacheWritePricePerMillion: 0,
    batchSupported: true,
    batchDiscountRate: 0.5,
    batchStacksWithCaching: true,
    batchEligibleComponents: { input: true, output: true, cachedInput: false, cacheWrite: false },
  };
}

const tiers: QualityTierRecord[] = [
  { modelId: "gpt-6.2-sol", taskType: "Chat", tier: "mid", verified: true },
  { modelId: "claude-sonnet-5-5", taskType: "Chat", tier: "mid", verified: true },
  { modelId: "claude-haiku-5-5", taskType: "Chat", tier: "small", verified: true },
];

function engineResult(line = workload): CostEngineResult {
  return calculateCostEngine({
    workloads: [line],
    pricingCatalogue: [pricing("gpt-6.2-sol", 20), pricing("claude-sonnet-5-5", 10), pricing("claude-haiku-5-5", 5)],
    qualityTiers: tiers,
  });
}

function stateFor(result: CostEngineResult, lines: WorkloadLine[] = [workload]): ResultsExperienceState {
  return { status: "success", result, reportId: "00000000-0000-4000-8000-000000000099", workloads: lines, errorMessage: null };
}

function renderDashboard(state: ResultsExperienceState) {
  return renderToStaticMarkup(createElement(ResultsDashboard, { state, onEdit: () => undefined }));
}

describe("ResultsDashboard", () => {
  it("renders a valid CostEngineResult and its actual monthly and annual savings", () => {
    const result = engineResult();
    const html = renderDashboard(stateFor(result));

    expect(html).toContain("Your optimization overview");
    expect(html).toContain("Get this report by email");
    expect(html).toContain("Saved report · 00000000-0000-4000-8000-000000000099");
    expect(html).toContain(`Current monthly spend`);
    expect(html).toContain(`Estimated monthly savings`);
    expect(html).toContain("$23.60");
    expect(result.totals.monthlySavingsUsd).toBe(23.6);
    expect(result.totals.annualSavingsUsd).toBe(283.2);
    expect(html).toContain("$283.20");
  });

  it("shows workload provider, task, selected recommendation, and engine stage costs", () => {
    const result = engineResult();
    const html = renderDashboard(stateFor(result));

    expect(html).toContain("Chat · Included");
    expect(html).toContain("Current: OpenAI · GPT-6.2 Sol");
    expect(html).toContain("Selected primary: Anthropic · Claude Sonnet 5.5");
    expect(html).toContain("Selected by the engine from verified, task-tier-eligible pricing.");
    expect(html).toContain("Primary-stage cost");
  });

  it("does not show unverified alternatives and only shows an engine-selected option", () => {
    const excludedWorkload = { ...workload, modelId: "gpt-6.3-astra" };
    const result = calculateCostEngine({
      workloads: [excludedWorkload],
      pricingCatalogue: [pricing("gpt-6.2-sol", 20)],
      qualityTiers: tiers,
    });
    const excludedHtml = renderDashboard(stateFor(result, [excludedWorkload]));
    expect(excludedHtml).toContain("No verified eligible model option is available.");
    expect(excludedHtml).not.toContain("Claude Sonnet 5.5");

    const html = renderDashboard(stateFor(engineResult()));
    expect(html.match(/Engine-selected model option/g)).toHaveLength(1);
    expect(html).toContain("does not include a ranked alternatives list");
  });

  it("displays each optimization lever from the engine savings breakdown", () => {
    const result = engineResult();
    const html = renderDashboard(stateFor(result));

    for (const key of ["downgrade", "routing", "caching", "batch", "meterline"] as const) {
      expect(html).toContain(result.workloads[0]!.savings[key].toFixed(2));
    }
    expect(html).toContain("Intelligent routing");
    expect(html).toContain("Prompt caching");
    expect(html).toContain("Batch processing");
  });

  it("shows the Meterline CTA only above $1,000 in monthly savings", () => {
    const base = engineResult();
    const atThreshold = { ...base, totals: { ...base.totals, monthlySavingsUsd: 1_000 } };
    const aboveThreshold = { ...base, totals: { ...base.totals, monthlySavingsUsd: 1_000.01 } };

    expect(renderDashboard(stateFor(atThreshold))).not.toContain("Committed capacity may be relevant");
    expect(renderDashboard(stateFor(aboveThreshold))).toContain("Committed capacity may be relevant");
  });

  it("shows the low-savings message only below $50 and treats both thresholds inclusively as normal", () => {
    const base = engineResult();
    const below = { ...base, totals: { ...base.totals, monthlySavingsUsd: 49.99 } };
    const atFifty = { ...base, totals: { ...base.totals, monthlySavingsUsd: 50 } };
    const atThousand = { ...base, totals: { ...base.totals, monthlySavingsUsd: 1_000 } };

    expect(renderDashboard(stateFor(below))).toContain("Optimization opportunities are limited");
    expect(renderDashboard(stateFor(atFifty))).toContain("Optimization summary");
    expect(renderDashboard(stateFor(atFifty))).not.toContain("Optimization opportunities are limited");
    expect(renderDashboard(stateFor(atThousand))).toContain("Optimization summary");
  });

  it("clears stale results when workload input changes", () => {
    const successful = resultsExperienceReducer(INITIAL_RESULTS_STATE, {
      type: "calculation-succeeded",
      result: engineResult(),
      workloads: [workload],
      reportId: "00000000-0000-4000-8000-000000000099",
    });
    const edited = resultsExperienceReducer(successful, { type: "workloads-edited" });

    expect(edited).toEqual(INITIAL_RESULTS_STATE);
    expect(renderDashboard(edited)).toContain("Your results will appear here");
  });

  it("renders empty, loading, and calculation-error states", () => {
    const emptyHtml = renderDashboard(INITIAL_RESULTS_STATE);
    expect(emptyHtml).toContain("Complete and validate your workload");
    expect(emptyHtml).not.toContain("Share report");
    expect(emptyHtml).not.toContain("Get this report by email");
    expect(renderDashboard({ ...INITIAL_RESULTS_STATE, status: "loading" })).toContain("Running the deterministic cost engine");
    expect(renderDashboard({ ...INITIAL_RESULTS_STATE, status: "error", errorMessage: "Calculation failed." })).toContain("Calculation failed.");
  });

  it("uses the engine-provided monthly savings field without deriving it from displayed costs", () => {
    const base = engineResult();
    const result = {
      ...base,
      totals: { ...base.totals, monthlySavingsUsd: 41.25, annualSavingsUsd: 333.33 },
    };
    const html = renderDashboard(stateFor(result));

    expect(html).toContain("$41.25");
    expect(html).toContain("$333.33");
  });
});
