import Link from "next/link";

export default function PublicReportNotFound() {
  return <main className="mx-auto flex min-h-[60vh] w-full max-w-3xl flex-col items-start justify-center px-5 py-16"><p className="text-sm font-semibold text-indigo-600">TokenWise report</p><h1 className="mt-3 text-3xl font-semibold tracking-tight text-zinc-950">Report not found</h1><p className="mt-3 max-w-xl text-sm leading-6 text-zinc-600">This shared report is unavailable. The link may be invalid or the report may no longer be accessible.</p><Link href="/" className="mt-6 rounded-xl bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-white">Return to TokenWise</Link></main>;
}
