"use client";

import { useRef, useState, type FormEvent } from "react";
import { LeadSubmissionResponseSchema, MONTHLY_SPEND_BANDS } from "@/lib/leads";

export function acquireLeadSubmission(lock: { current: boolean }) {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

const SPEND_LABELS: Record<(typeof MONTHLY_SPEND_BANDS)[number], string> = {
  under_1k: "Under $1,000",
  "1k_10k": "$1,000–$10,000",
  "10k_50k": "$10,000–$50,000",
  over_50k: "$50,000 or more",
};

export function LeadCaptureForm({ reportId }: { reportId: string }) {
  const submissionLock = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isComplete, setIsComplete] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [feedbackIsError, setFeedbackIsError] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!acquireLeadSubmission(submissionLock)) return;
    setIsSubmitting(true);
    setFeedback("");
    setFeedbackIsError(false);

    try {
      const values = new FormData(event.currentTarget);
      const email = String(values.get("email") ?? "").trim();
      const companyName = String(values.get("companyName") ?? "").trim();
      const jobRole = String(values.get("jobRole") ?? "").trim();
      const monthlySpendBand = String(values.get("monthlySpendBand") ?? "");
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportId,
          email,
          ...(companyName ? { companyName } : {}),
          ...(jobRole ? { jobRole } : {}),
          ...(monthlySpendBand ? { monthlySpendBand } : {}),
        }),
      });
      const payload: unknown = await response.json().catch(() => null);
      const parsed = LeadSubmissionResponseSchema.safeParse(payload);
      if (!response.ok || !parsed.success) {
        if (!response.ok && payload && typeof payload === "object" && "message" in payload && typeof payload.message === "string") {
          throw new Error(payload.message);
        }
        throw new Error("We couldn’t save your details. Please check the email address and try again.");
      }
      setIsComplete(true);
      setFeedback(parsed.data.message);
    } catch (error) {
      setFeedbackIsError(true);
      setFeedback(error instanceof Error ? error.message : "We couldn’t save your details. Please try again.");
    } finally {
      submissionLock.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6" aria-labelledby="lead-heading">
      <h3 id="lead-heading" className="text-lg font-semibold text-zinc-950">Get this report by email</h3>
      <p className="mt-1 text-sm leading-6 text-zinc-600">Share your email to receive a one-time confirmation with your saved report link.</p>
      <form className="mt-5 grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit}>
        <div className="sm:col-span-2">
          <label htmlFor="lead-email" className="mb-1.5 block text-sm font-medium text-zinc-800">Email address <span aria-hidden="true">*</span></label>
          <input id="lead-email" name="email" type="email" autoComplete="email" required maxLength={254} disabled={isSubmitting || isComplete} className="field-control" />
        </div>
        <div>
          <label htmlFor="lead-company" className="mb-1.5 block text-sm font-medium text-zinc-800">Company name <span className="font-normal text-zinc-500">(optional)</span></label>
          <input id="lead-company" name="companyName" autoComplete="organization" maxLength={120} disabled={isSubmitting || isComplete} className="field-control" />
        </div>
        <div>
          <label htmlFor="lead-role" className="mb-1.5 block text-sm font-medium text-zinc-800">Job role <span className="font-normal text-zinc-500">(optional)</span></label>
          <input id="lead-role" name="jobRole" autoComplete="organization-title" maxLength={100} disabled={isSubmitting || isComplete} className="field-control" />
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="lead-spend" className="mb-1.5 block text-sm font-medium text-zinc-800">Approximate monthly LLM spend <span className="font-normal text-zinc-500">(optional)</span></label>
          <select id="lead-spend" name="monthlySpendBand" disabled={isSubmitting || isComplete} className="field-control">
            <option value="">Prefer not to say</option>
            {MONTHLY_SPEND_BANDS.map((band) => <option key={band} value={band}>{SPEND_LABELS[band]}</option>)}
          </select>
        </div>
        <p className="sm:col-span-2 text-xs leading-5 text-zinc-600">Privacy: we use these details only to associate your request with this report and send the one-time confirmation. This does not subscribe you to marketing emails.</p>
        <div className="sm:col-span-2 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <button type="submit" disabled={isSubmitting || isComplete} className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
            {isSubmitting ? "Saving…" : isComplete ? "Details saved" : "Email me this report"}
          </button>
          {feedback && <p role={feedbackIsError ? "alert" : "status"} className={`text-sm ${feedbackIsError ? "text-red-700" : "text-emerald-800"}`}>{feedback}</p>}
        </div>
      </form>
    </section>
  );
}
