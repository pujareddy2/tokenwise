"use client";

import { useReducer } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { WorkloadForm } from "@/components/WorkloadForm";
import { INITIAL_RESULTS_STATE, ResultsDashboard, resultsExperienceReducer } from "@/components/ResultsDashboard";

export default function HomePage() {
  const [resultsState, dispatchResults] = useReducer(resultsExperienceReducer, INITIAL_RESULTS_STATE);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-16">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm font-semibold text-indigo-600">Find the savings hiding in your stack</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">Understand what your LLM workload really costs.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-zinc-600 sm:text-lg">Tell TokenWise what you run today. We&apos;ll turn your usage into a clear starting point for smarter model choices.</p>
        </div>
        <WorkloadForm
          onCalculationStarted={() => dispatchResults({ type: "calculation-started" })}
          onCalculated={(result, workloads, reportId) => dispatchResults({ type: "calculation-succeeded", result, workloads, reportId })}
          onCalculationFailed={(message) => dispatchResults({ type: "calculation-failed", message })}
          onWorkloadsChanged={() => dispatchResults({ type: "workloads-edited" })}
        />
        <ResultsDashboard state={resultsState} onEdit={() => dispatchResults({ type: "workloads-edited" })} />
      </main>
    </div>
  );
}
