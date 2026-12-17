"use client";

import { useState } from "react";
import type { CostEngineResult, WorkloadCostResult } from "@/lib/cost-engine";
import { VERIFIED_QUALITY_TIERS } from "@/lib/cost-engine/catalogue";
import { LeadCaptureForm } from "@/components/LeadCaptureForm";
import { createPublicReportUrl } from "@/lib/public-report-url";
import { MODELS_BY_PROVIDER, type WorkloadLine } from "@/lib/workload";

export type ResultsExperienceState = {
  status: "idle" | "loading" | "error" | "success";
  result: CostEngineResult | null;
  reportId: string | null;
  workloads: WorkloadLine[];
  errorMessage: string | null;
};

export type ResultsExperienceAction =
  | { type: "calculation-started" }
  | { type: "calculation-succeeded"; result: CostEngineResult; workloads: WorkloadLine[]; reportId: string }
  | { type: "calculation-failed"; message: string }
  | { type: "workloads-edited" };

export const INITIAL_RESULTS_STATE: ResultsExperienceState = {
  status: "idle",
  result: null,
  reportId: null,
  workloads: [],
  errorMessage: null,
};

export function resultsExperienceReducer(
  state: ResultsExperienceState,
  action: ResultsExperienceAction,
): ResultsExperienceState {
  switch (action.type) {
    case "calculation-started":
      return { ...INITIAL_RESULTS_STATE, status: "loading" };
    case "calculation-succeeded":
      return {
        status: "success",
        result: action.result,
        reportId: action.reportId,
        workloads: action.workloads,
        errorMessage: null,
      };
    case "calculation-failed":
      return { ...INITIAL_RESULTS_STATE, status: "error", errorMessage: action.message };
    case "workloads-edited":
      return INITIAL_RESULTS_STATE;
  }
}

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function money(value: number | null) {
  return value === null ? "Not available" : USD.format(value);
}

function modelName(modelId: string) {
  for (const [provider, models] of Object.entries(MODELS_BY_PROVIDER)) {
    const model = models.find((candidate) => candidate.id === modelId);
    if (model) return { name: model.name, provider };
  }
  return { name: modelId, provider: "Provider not listed" };
}

function sumLever(result: CostEngineResult, key: keyof WorkloadCostResult["savings"]) {
  return result.workloads.reduce((total, workload) => total + workload.savings[key], 0);
}

function StatePanel({ title, children, tone = "neutral" }: { title: string; children: React.ReactNode; tone?: "neutral" | "error" }) {
  const style = tone === "error"
    ? "border-red-200 bg-red-50 text-red-900"
    : "border-zinc-200 bg-white text-zinc-700";
  return <section className={`mt-8 rounded-2xl border p-6 ${style}`} aria-live="polite"><h2 className="text-lg font-semibold">{title}</h2><div className="mt-2 text-sm leading-6">{children}</div></section>;
}

export function ResultsDashboard({
  state,
  onEdit,
}: {
  state: ResultsExperienceState;
  onEdit: () => void;
}) {
  if (state.status === "loading") {
    return <StatePanel title="Calculating your results"><p role="status">Running the deterministic cost engine on your validated workload…</p></StatePanel>;
  }
  if (state.status === "error") {
    return <StatePanel title="We couldn’t calculate these results" tone="error"><p role="alert">{state.errorMessage || "Review your workload and try again."}</p><button type="button" onClick={onEdit} className="mt-4 rounded-lg bg-zinc-950 px-4 py-2 font-semibold text-white">Return to workloads</button></StatePanel>;
  }
  if (state.status !== "success" || !state.result) {
    return <StatePanel title="Your results will appear here"><p>Complete and validate your workload, then select <strong>Calculate optimization</strong>. Results will be based on verified catalogue data and the deterministic engine.</p></StatePanel>;
  }

  const { result, workloads } = state;
  const monthlySavings = result.totals.monthlySavingsUsd;
  const current = result.totals.currentMonthlyUsd;
  const optimized = result.totals.optimizedMonthlyUsd;
  const optimizedWidth = current > 0 ? Math.min(100, Math.max(0, optimized / current * 100)) : 0;
  const savingsTone = monthlySavings > 1_000
    ? "border-indigo-200 bg-indigo-50 text-indigo-950"
    : monthlySavings < 50
      ? "border-amber-200 bg-amber-50 text-amber-950"
      : "border-zinc-200 bg-white text-zinc-950";

  return (
    <section className="mt-10 space-y-6" aria-labelledby="results-heading">
      <div className="flex flex-col gap-4 rounded-3xl bg-zinc-950 p-6 text-white sm:flex-row sm:items-end sm:justify-between sm:p-8">
        <div>
          <p className="text-sm font-semibold text-indigo-300">Step 2 · Results</p>
          <h2 id="results-heading" className="mt-2 text-3xl font-semibold tracking-tight">Your optimization overview</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-300">Engine results for {result.totals.includedWorkloadCount} included workload{result.totals.includedWorkloadCount === 1 ? "" : "s"}. {result.totals.excludedWorkloadCount > 0 && `${result.totals.excludedWorkloadCount} workload${result.totals.excludedWorkloadCount === 1 ? " was" : "s were"} excluded from aggregate totals.`}</p>
          <p className="mt-2 text-xs text-emerald-300">Saved report · {state.reportId}</p>
        </div>
        <button type="button" onClick={onEdit} className="shrink-0 rounded-xl border border-white/25 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10">Edit workloads</button>
      </div>

      <ShareReportAction reportId={state.reportId!} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi title="Current monthly spend" value={money(current)} detail="Engine baseline · per month" />
        <Kpi title="Optimized monthly spend" value={money(optimized)} detail="After modeled optimizations" />
        <Kpi title="Estimated monthly savings" value={money(monthlySavings)} detail="Current minus optimized monthly spend" emphasis />
        <Kpi title="Estimated annual savings" value={money(result.totals.annualSavingsUsd)} detail="Engine estimate · per year" />
      </div>

      <div className={`rounded-2xl border p-5 sm:p-6 ${savingsTone}`}>
        {monthlySavings > 1_000 ? (
          <><h3 className="text-lg font-semibold">Committed capacity may be relevant</h3><p className="mt-2 text-sm leading-6">The modeled monthly savings exceed $1,000. Meterline committed-capacity options may be worth evaluating against your actual usage and terms. This estimate is not a quote or commitment.</p></>
        ) : monthlySavings < 50 ? (
          <><h3 className="text-lg font-semibold">Optimization opportunities are limited</h3><p className="mt-2 text-sm leading-6">The currently verified options produce less than $50 in estimated monthly savings. We don’t offer a price-alert integration here.</p></>
        ) : (
          <><h3 className="text-lg font-semibold">Optimization summary</h3><p className="mt-2 text-sm leading-6">The engine found {money(monthlySavings)} in estimated monthly savings for the supplied workload.</p></>
        )}
      </div>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="comparison-heading">
        <h3 id="comparison-heading" className="text-lg font-semibold text-zinc-950">Monthly spend comparison</h3>
        <p className="mt-1 text-sm text-zinc-600">A visual comparison of the engine’s aggregate monthly totals.</p>
        <div className="mt-6 space-y-5" role="img" aria-label={`Current monthly cost ${money(current)}; optimized monthly cost ${money(optimized)}`}>
          <CostBar label="Current" value={current} width={100} color="bg-zinc-700" />
          <CostBar label="Optimized" value={optimized} width={optimizedWidth} color="bg-indigo-600" />
          <div className="border-t border-zinc-100 pt-4 text-sm font-semibold text-emerald-800">Estimated monthly savings: {money(monthlySavings)}</div>
        </div>
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="lever-heading">
        <h3 id="lever-heading" className="text-lg font-semibold text-zinc-950">Savings by optimization lever</h3>
        <p className="mt-1 text-sm text-zinc-600">Contributions are taken from the engine’s per-workload savings; each stage is reconciled once.</p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Lever label="Model downgrade" value={sumLever(result, "downgrade")} />
          <Lever label="Intelligent routing" value={sumLever(result, "routing")} />
          <Lever label="Prompt caching" value={sumLever(result, "caching")} />
          <Lever label="Batch processing" value={sumLever(result, "batch")} />
          <Lever label="Meterline committed-capacity discount" value={sumLever(result, "meterline")} />
        </dl>
        {result.reconciliation.status === "failed" && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">The engine reported a reconciliation issue: {result.reconciliation.failureReason ?? "the totals are outside the configured tolerance."}</p>}
      </section>

      <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="breakdown-heading">
        <h3 id="breakdown-heading" className="text-lg font-semibold text-zinc-950">Workload breakdown</h3>
        <p className="mt-1 text-sm text-zinc-600">Costs and selected models are from each workload’s engine result.</p>
        {result.workloads.length === 0 ? <p className="mt-4 text-sm text-zinc-600">No workload results were returned.</p> : (
          <div className="mt-5 space-y-4">
            {result.workloads.map((workloadResult) => {
              const source = workloads.find((line) => line.id === workloadResult.workloadId);
              return <WorkloadCard key={workloadResult.workloadId} result={workloadResult} source={source} />;
            })}
          </div>
        )}
      </section>

      <details className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6">
        <summary className="cursor-pointer font-semibold text-zinc-950">Assumptions and calculation disclosure</summary>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-zinc-600">
          <li>Pricing is based on the currently verified catalogue; promotional pricing can expire and may then be excluded until replacement rates are verified.</li>
          <li>Model eligibility depends on verified quality-tier mappings for the workload’s task type.</li>
          <li>Optimization opportunities depend on the workload characteristics and supplied inputs; savings are estimates, not measured outcomes or guarantees.</li>
          <li>Models or optimization strategies without verified data may be excluded from authoritative calculations.</li>
          {result.assumptions.map((assumption, index) => <li key={`${index}-${assumption}`}>{assumption}</li>)}
        </ul>
        <p className="mt-4 text-xs text-zinc-500">Reconciliation: {result.reconciliation.status} · tolerance {money(result.reconciliation.toleranceUsd)}.</p>
      </details>
      {state.reportId && <LeadCaptureForm reportId={state.reportId} />}
    </section>
  );
}

function ShareReportAction({ reportId }: { reportId: string }) {
  const [showFallback, setShowFallback] = useState(false);
  const [status, setStatus] = useState("");
  const reportUrl = createPublicReportUrl(reportId);

  async function shareReport() {
    if (!reportUrl) return;
    try {
      if (!navigator.clipboard?.writeText) {
        setShowFallback(true);
        setStatus("Clipboard access is unavailable. Select and copy the report link below.");
        return;
      }
      await navigator.clipboard.writeText(reportUrl);
      setStatus("Report link copied.");
      setShowFallback(false);
    } catch {
      setShowFallback(true);
      setStatus("Clipboard access was blocked. Select and copy the report link below.");
    }
  }

  if (!reportUrl) {
    return <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Sharing is unavailable because the canonical application URL is not configured.</p>;
  }

  return <section className="flex flex-col gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 sm:flex-row sm:items-center sm:justify-between" aria-label="Share saved report">
    <div><h3 className="text-sm font-semibold text-zinc-950">Share this saved report</h3><p className="mt-1 text-xs text-zinc-600">Anyone with this link can view the sanitized report summary.</p></div>
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <button type="button" onClick={shareReport} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">Share report</button>
      {status && <p role="status" className="text-xs text-zinc-700">{status}</p>}
      {showFallback && <input aria-label="Public report link" readOnly value={reportUrl} onFocus={(event) => event.currentTarget.select()} className="field-control min-w-64 bg-white text-xs" />}
    </div>
  </section>;
}

function WorkloadCard({ result, source }: { result: WorkloadCostResult; source?: WorkloadLine }) {
  const currentName = modelName(result.currentModelId);
  const primary = result.primaryModelId ? modelName(result.primaryModelId) : null;
  const primaryStage = result.stageCosts.postDowngrade;
  const workloadSavings = result.includedInTotals
    ? Object.values(result.savings).reduce((total, saving) => total + saving, 0)
    : null;
  const selectedTier = source && result.primaryModelId
    ? VERIFIED_QUALITY_TIERS.find((tier) => tier.modelId === result.primaryModelId && tier.taskType === source.taskType && tier.verified && !tier.provisional)
    : undefined;

  return (
    <article className="rounded-xl border border-zinc-200 p-4 sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{source?.taskType ?? "Task type unavailable"} · {result.includedInTotals ? "Included" : "Excluded"}</p>
          <h4 className="mt-2 text-base font-semibold text-zinc-950">{currentName.name}</h4>
          <p className="text-sm text-zinc-600">Current: {source?.provider ?? currentName.provider} · {currentName.name}</p>
          <p className="mt-1 text-sm text-zinc-600">Selected primary: {primary ? `${primary.provider} · ${primary.name}` : "Unavailable"}</p>
          {primary && <p className="mt-1 text-xs text-zinc-500">{primary.name === currentName.name ? "The engine retained the current model; no lower-cost alternative was selected." : "Selected by the engine from verified, task-tier-eligible pricing."}{selectedTier ? ` Verified task tier: ${selectedTier.tier}.` : ""}</p>}
          {result.routingModelId && <p className="mt-2 text-xs text-indigo-700">Routing model selected: {modelName(result.routingModelId).name}. Routing share follows the engine assumption shown below.</p>}
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm lg:min-w-64">
          <dt className="text-zinc-500">Current monthly cost</dt><dd className="text-right font-medium">{money(result.stageCosts.baseline)}</dd>
          <dt className="text-zinc-500">Optimized monthly cost</dt><dd className="text-right font-medium">{money(result.stageCosts.optimized)}</dd>
          <dt className="text-zinc-500">Estimated savings</dt><dd className="text-right font-semibold text-emerald-700">{money(workloadSavings)}</dd>
        </dl>
      </div>
      {!result.includedInTotals && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This workload is excluded from aggregate totals because its required pricing or quality eligibility was unavailable.</p>}
      {result.exclusions.length > 0 && <ul className="mt-3 space-y-1 text-xs leading-5 text-amber-800">{result.exclusions.map((exclusion, index) => <li key={`${exclusion.code}-${index}`}>{exclusion.message}</li>)}</ul>}
      {result.assumptions.map((assumption, index) => <p key={`${index}-${assumption}`} className="mt-2 text-xs leading-5 text-zinc-500">{assumption}</p>)}
      <div className="mt-4 border-t border-zinc-100 pt-3">
        <h5 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">Engine-selected model option</h5>
        {primary && result.includedInTotals ? (
          <div className="mt-2 flex flex-col justify-between gap-1 text-sm sm:flex-row sm:items-center">
            <span className="font-medium text-zinc-800">{primary.provider} · {primary.name}{selectedTier ? ` · ${selectedTier.tier} tier` : ""}</span>
            <span className="text-zinc-600">Primary-stage cost {money(primaryStage)} · downgrade savings {money(result.savings.downgrade)}</span>
          </div>
        ) : <p className="mt-2 text-sm text-zinc-600">No verified eligible model option is available.</p>}
        <p className="mt-2 text-xs text-zinc-500">The engine result does not include a ranked alternatives list or separate routed-model costs; no additional alternatives are estimated here.</p>
      </div>
    </article>
  );
}

function Kpi({ title, value, detail, emphasis = false }: { title: string; value: string; detail: string; emphasis?: boolean }) {
  return <article className={`rounded-2xl border p-5 ${emphasis ? "border-emerald-200 bg-emerald-50" : "border-zinc-200 bg-white"}`}><h3 className="text-sm font-medium text-zinc-600">{title}</h3><p className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950">{value}</p><p className="mt-2 text-xs text-zinc-500">{detail}</p></article>;
}

function CostBar({ label, value, width, color }: { label: string; value: number; width: number; color: string }) {
  return <div className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm"><span className="font-medium text-zinc-700">{label}</span><div className="h-3 overflow-hidden rounded-full bg-zinc-100"><div className={`h-full rounded-full ${color}`} style={{ width: `${width}%` }} /></div><span className="min-w-24 text-right font-semibold text-zinc-900">{money(value)}</span></div>;
}

function Lever({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-zinc-50 p-4"><dt className="text-sm text-zinc-600">{label}</dt><dd className="mt-2 text-lg font-semibold text-zinc-950">{money(value)}</dd></div>;
}
