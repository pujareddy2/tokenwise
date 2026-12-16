import { SiteHeader } from "@/components/SiteHeader";
import { WorkloadForm } from "@/components/WorkloadForm";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 py-10 sm:px-8 sm:py-16">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-sm font-semibold text-indigo-600">Find the savings hiding in your stack</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-zinc-950 sm:text-5xl">Understand what your LLM workload really costs.</h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-zinc-600 sm:text-lg">Tell TokenWise what you run today. We&apos;ll turn your usage into a clear starting point for smarter model choices.</p>
        </div>
        <WorkloadForm />
      </main>
    </div>
  );
}
