import { SiteHeader } from "@/components/SiteHeader";

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-6 py-16">
        <div className="max-w-2xl space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Environment Initialized
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 sm:text-4xl">
            TokenWise — LLM Cost Optimizer
          </h1>
          <p className="text-base leading-relaxed text-zinc-600">
            Next.js App Router, TypeScript, Tailwind CSS, and ESLint are
            configured and ready for core feature implementation.
          </p>
        </div>
      </main>
    </div>
  );
}
