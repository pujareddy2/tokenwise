import type { PublicReport } from "@/lib/public-report";

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function money(value: number | null) {
  return value === null ? "Not available" : USD.format(value);
}

export function PublicReportView({ report }: { report: PublicReport }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8 sm:py-14">
      <div className="rounded-3xl bg-zinc-950 p-6 text-white sm:p-9">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 text-sm font-bold">TW</span>
          <span className="text-lg font-semibold">TokenWise</span>
          <span className="ml-auto rounded-full border border-white/20 px-3 py-1 text-xs text-zinc-200">Shared estimate</span>
        </div>
        <p className="mt-8 text-sm font-semibold text-indigo-300">LLM COST OPTIMIZATION</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Cost optimization report</h1>
        <p className="mt-3 text-sm text-zinc-300">Created {new Date(report.createdAt).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" })} · Based on verified pricing available at that time</p>
        <p className="mt-5 max-w-3xl rounded-xl border border-amber-300/30 bg-amber-300/10 p-4 text-sm leading-6 text-amber-100">{report.disclaimer}</p>
      </div>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Report summary">
        <SummaryCard label="Current monthly spend" value={money(report.totals.currentMonthlyUsd)} detail="Estimated monthly baseline" />
        <SummaryCard label="Optimized monthly spend" value={money(report.totals.optimizedMonthlyUsd)} detail="After modeled optimizations" />
        <SummaryCard label="Estimated monthly savings" value={money(report.totals.monthlySavingsUsd)} detail="Estimate · per month" highlight />
        <SummaryCard label="Estimated annual savings" value={money(report.totals.annualSavingsUsd)} detail="Estimate · per year" />
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7" aria-labelledby="public-workloads-heading">
        <h2 id="public-workloads-heading" className="text-xl font-semibold text-zinc-950">Workload breakdown</h2>
        <div className="mt-5 space-y-4">
          {report.workloads.map((workload, index) => (
            <article key={`${workload.taskType}-${index}`} className="rounded-xl border border-zinc-200 p-4 sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{workload.taskType}</p>
              <div className="mt-3 grid gap-4 lg:grid-cols-[1fr_1fr_auto] lg:items-start">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-500">Current model</h3>
                  <p className="mt-1 font-medium text-zinc-950">{workload.currentModel.provider} · {workload.currentModel.name}</p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-zinc-500">Recommended primary</h3>
                  <p className="mt-1 font-medium text-zinc-950">{workload.recommendedModel ? `${workload.recommendedModel.provider} · ${workload.recommendedModel.name}` : "No different verified primary selected"}</p>
                  {workload.recommendedModel?.qualityTier && <p className="mt-1 text-xs text-zinc-500">Verified task tier: {workload.recommendedModel.qualityTier}</p>}
                  {workload.routingModel && <p className="mt-2 text-xs text-indigo-700">Routing model: {workload.routingModel.provider} · {workload.routingModel.name}</p>}
                </div>
                <div className="grid grid-cols-3 gap-4 text-sm lg:text-right">
                  <div><p className="text-xs text-zinc-500">Current</p><p className="mt-1 font-semibold">{money(workload.currentMonthlyUsd)}</p></div>
                  <div><p className="text-xs text-zinc-500">Optimized</p><p className="mt-1 font-semibold">{money(workload.optimizedMonthlyUsd)}</p></div>
                  <div><p className="text-xs text-zinc-500">Savings</p><p className="mt-1 font-semibold text-emerald-700">{money(workload.savingsMonthlyUsd)}</p></div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7" aria-labelledby="public-optimization-heading">
        <h2 id="public-optimization-heading" className="text-xl font-semibold text-zinc-950">Optimization contributions</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Contribution label="Model downgrade" value={report.optimizationContributions.downgradeUsd} />
          <Contribution label="Intelligent routing" value={report.optimizationContributions.routingUsd} />
          <Contribution label="Prompt caching" value={report.optimizationContributions.cachingUsd} />
          <Contribution label="Batch processing" value={report.optimizationContributions.batchUsd} />
          <Contribution label="Meterline committed-capacity discount" value={report.optimizationContributions.meterlineUsd} />
        </dl>
      </section>

      <details className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5 sm:p-7">
        <summary className="cursor-pointer font-semibold text-zinc-950">Assumptions and disclaimers</summary>
        <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-6 text-zinc-600">
          {report.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}
          <li>{report.disclaimer}</li>
        </ul>
      </details>
      <footer className="mt-8 text-center text-xs leading-5 text-zinc-500">TokenWise report · {report.reportId}</footer>
    </main>
  );
}

function SummaryCard({ label, value, detail, highlight = false }: { label: string; value: string; detail: string; highlight?: boolean }) {
  return <article className={`rounded-2xl border p-5 ${highlight ? "border-emerald-200 bg-emerald-50" : "border-zinc-200 bg-white"}`}><h2 className="text-sm font-medium text-zinc-600">{label}</h2><p className="mt-3 text-2xl font-semibold tracking-tight text-zinc-950">{value}</p><p className="mt-2 text-xs text-zinc-500">{detail}</p></article>;
}

function Contribution({ label, value }: { label: string; value: number }) {
  return <div className="rounded-xl bg-zinc-50 p-4"><dt className="text-sm text-zinc-600">{label}</dt><dd className="mt-2 text-lg font-semibold text-zinc-950">{money(value)}</dd></div>;
}
