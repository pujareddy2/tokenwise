"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { IntakeErrorResponseSchema, IntakeResponseSchema, type IntakeFieldName, type IntakeResponse } from "@/lib/intake";
import type { CostEngineResult } from "@/lib/cost-engine";
import { ReportSubmissionGate, createReportForWorkloads, reportSubmitButtonLabel } from "@/lib/reports-client";
import {
  createDefaultWorkloadLine,
  MODELS_BY_PROVIDER,
  PROVIDERS,
  QUALITY_REQUIREMENTS,
  TASK_TYPES,
  WorkloadLine,
  WorkloadLinesSchema,
  WORKLOAD_STORAGE_KEY,
} from "@/lib/workload";

type FieldName = keyof WorkloadLine;
type EditableFieldName = Exclude<FieldName, "id">;
type ErrorMap = Record<string, string>;
type IntakeProviderMode = "checking" | "openai" | "mock" | "disabled" | "unknown";

export type WorkloadDraft = {
  id: string;
  provider: WorkloadLine["provider"] | null;
  modelId: string | null;
  monthlyRequests: number | null;
  averageInputTokens: number | null;
  averageOutputTokens: number | null;
  taskType: WorkloadLine["taskType"] | null;
  qualityRequirement: WorkloadLine["qualityRequirement"] | null;
  repeatedPrefixShare: number | null;
  eligibleRequests: number | null;
  inferredFields?: IntakeFieldName[];
  missingFields?: IntakeFieldName[];
};

const FIELD_LABELS: Record<FieldName, string> = {
  id: "Row",
  provider: "Provider",
  modelId: "Model",
  monthlyRequests: "Monthly requests",
  averageInputTokens: "Average input tokens/request",
  averageOutputTokens: "Average output tokens/request",
  taskType: "Task type",
  qualityRequirement: "Quality requirement",
  repeatedPrefixShare: "Repeated input prefix share (%)",
  eligibleRequests: "Requests eligible to wait 24 hours",
};

export function IntakeModeNotice({ mode }: { mode: IntakeProviderMode }) {
  if (mode === "mock") {
    return <p className="mt-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-950" role="status">DEVELOPMENT MOCK MODE — deterministic pattern matching only; no OpenAI request or API credit is used.</p>;
  }
  if (mode === "disabled") {
    return <p className="mt-1 text-sm text-amber-800" role="status">Development mock extraction is disabled outside development. Configure the real OpenAI provider to enable extraction.</p>;
  }
  if (mode === "unknown") {
    return <p className="mt-1 text-sm text-zinc-600" role="status">Extraction mode could not be confirmed. Manual workload entry is still available.</p>;
  }
  if (mode === "checking") {
    return <p className="mt-1 text-sm text-zinc-600" role="status">Checking the configured extraction mode…</p>;
  }
  return <p className="mt-1 text-sm leading-6 text-zinc-600">OpenAI can draft workload fields for review. Missing or inferred values remain visible for you to confirm.</p>;
}

function getErrors(lines: WorkloadDraft[]): ErrorMap {
  const result = WorkloadLinesSchema.safeParse(lines);
  if (result.success) return {};

  return result.error.issues.reduce<ErrorMap>((errors, issue) => {
    const [rowIndex, field] = issue.path;
    if (typeof rowIndex === "number" && typeof field === "string") {
      errors[`${rowIndex}.${field}`] ??= issue.message;
    }
    return errors;
  }, {});
}

export function intakeResponseToDrafts(response: IntakeResponse): WorkloadDraft[] {
  return response.lines.map((line) => ({
    id: line.id,
    provider: line.provider,
    modelId: line.modelId,
    monthlyRequests: line.monthlyRequests,
    averageInputTokens: line.averageInputTokens,
    averageOutputTokens: line.averageOutputTokens,
    taskType: line.taskType,
    qualityRequirement: line.qualityRequirement,
    repeatedPrefixShare: line.repeatedPrefixShare,
    eligibleRequests: line.eligibleRequests,
    inferredFields: line.inferredFields,
    missingFields: line.missingFields,
  }));
}

export function updateWorkloadDraft(lines: WorkloadDraft[], index: number, field: EditableFieldName, value: string | number | null): WorkloadDraft[] {
  return lines.map((line, lineIndex) => lineIndex === index ? { ...line, [field]: value } : line);
}

function fieldId(rowIndex: number, field: FieldName) {
  return `workload-${rowIndex}-${field}`;
}

export function WorkloadForm({
  onCalculated,
  onWorkloadsChanged,
  onCalculationStarted,
  onCalculationFailed,
}: {
  onCalculated?: (result: CostEngineResult, workloads: WorkloadLine[], reportId: string) => void;
  onWorkloadsChanged?: () => void;
  onCalculationStarted?: () => void;
  onCalculationFailed?: (message: string) => void;
} = {}) {
  const [lines, setLines] = useState<WorkloadDraft[]>(() => [createDefaultWorkloadLine("line-1")]);
  const [hydrated, setHydrated] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState("");
  const [intakeDescription, setIntakeDescription] = useState("");
  const [intakeStatus, setIntakeStatus] = useState<"idle" | "loading" | "error" | "success">("idle");
  const [intakeMessage, setIntakeMessage] = useState("");
  const [intakeProviderMode, setIntakeProviderMode] = useState<IntakeProviderMode>("checking");
  const [calculationResult, setCalculationResult] = useState<CostEngineResult | null>(null);
  const [reportId, setReportId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const submissionGate = useRef<ReportSubmissionGate | null>(null);
  if (submissionGate.current == null) submissionGate.current = new ReportSubmissionGate();
  const errors = useMemo(() => getErrors(lines), [lines]);
  const isValid = Object.keys(errors).length === 0;
  const canExtract = intakeDescription.trim().length >= 10;
  const intakeButtonLabel = !hydrated
    ? "Preparing form…"
    : intakeStatus === "loading"
      ? "Extracting…"
      : intakeStatus === "error"
        ? "Try again"
        : intakeStatus === "success"
          ? "Extract another workload"
          : canExtract
            ? "Extract workload"
            : "Enter at least 10 characters";

  function invalidateCalculation() {
    setCalculationResult(null);
    setReportId(null);
    onWorkloadsChanged?.();
  }

  useEffect(() => {
    const restoreTimer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(WORKLOAD_STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          const validation = WorkloadLinesSchema.safeParse(parsed);
          if (validation.success) {
            setLines(validation.data);
            setRestoreMessage("Your saved workload was restored.");
          } else {
            setRestoreMessage("The saved workload was invalid, so a fresh row was started.");
          }
        }
      } catch {
        setRestoreMessage("Saved workload data could not be read, so a fresh row was started.");
      } finally {
        setHydrated(true);
      }
    }, 0);

    return () => window.clearTimeout(restoreTimer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/intake", { method: "GET", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Intake mode unavailable");
        const payload: unknown = await response.json();
        if (!payload || typeof payload !== "object" || !("providerMode" in payload)) throw new Error("Invalid intake mode response");
        const mode = (payload as { providerMode?: unknown }).providerMode;
        if (mode === "openai" || mode === "mock" || mode === "disabled") setIntakeProviderMode(mode);
        else setIntakeProviderMode("unknown");
      })
      .catch(() => {
        if (!controller.signal.aborted) setIntakeProviderMode("unknown");
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (hydrated) {
      try {
        window.localStorage.setItem(WORKLOAD_STORAGE_KEY, JSON.stringify(lines));
      } catch {
        // Storage may be unavailable or full; keep the form usable without persistence.
      }
    }
  }, [hydrated, lines]);

  function updateLine(index: number, field: EditableFieldName, value: string | number | null) {
    invalidateCalculation();
    setLines((current) => updateWorkloadDraft(current, index, field, value));
  }

  function updateProvider(index: number, provider: WorkloadLine["provider"]) {
    const firstModel = MODELS_BY_PROVIDER[provider][0];
    invalidateCalculation();
    setLines((current) => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, provider, modelId: firstModel.id } : line,
    ));
  }

  function addLine() {
    invalidateCalculation();
    setLines((current) => [...current, createDefaultWorkloadLine(`line-${Date.now()}-${current.length + 1}`)]);
  }

  function removeLine(index: number) {
    if (lines.length === 1) return;
    invalidateCalculation();
    setLines((current) => current.filter((_, lineIndex) => lineIndex !== index));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (calculationResult || reportId || intakeStatus === "loading" || !submissionGate.current?.acquire()) return;
    if (!isValid) {
      const message = "Review the highlighted fields before calculating.";
      setCalculationResult(null);
      setRestoreMessage(message);
      onCalculationFailed?.(message);
      submissionGate.current.release();
      return;
    }

    setIsSaving(true);
    onCalculationStarted?.();
    try {
      const validation = WorkloadLinesSchema.safeParse(lines);
      if (!validation.success) throw new Error("Review the highlighted workload fields before calculating.");
      const report = await createReportForWorkloads(validation.data);
      setCalculationResult(report.result);
      setReportId(report.reportId);
      onCalculated?.(report.result, validation.data, report.reportId);
      setRestoreMessage(`Report ${report.reportId} was saved securely. The dashboard below shows the server-calculated results.`);
    } catch (error) {
      setCalculationResult(null);
      setReportId(null);
      const message = error instanceof Error ? error.message : "The workload could not be calculated. Review the fields and try again.";
      setRestoreMessage(message);
      onCalculationFailed?.(message);
    } finally {
      submissionGate.current?.release();
      setIsSaving(false);
    }
  }

  async function handleIntake() {
    if (intakeDescription.trim().length < 10) {
      setIntakeStatus("error");
      setIntakeMessage("Describe the workload in at least 10 characters.");
      return;
    }

    setIntakeStatus("loading");
    setIntakeMessage("");
    try {
      const response = await fetch("/api/intake", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: intakeDescription }),
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const error = IntakeErrorResponseSchema.safeParse(payload);
        throw new Error(error.success ? error.data.message : "AI intake could not be completed.");
      }
      const parsed = IntakeResponseSchema.safeParse(payload);
      if (!parsed.success) throw new Error("AI intake returned invalid workload data.");

      const drafts = intakeResponseToDrafts(parsed.data);
      invalidateCalculation();
      setLines(drafts);
      setIntakeStatus("success");
      setIntakeProviderMode(parsed.data.providerMode);
      const workloadCount = drafts.length;
      const extractedMessage = `${workloadCount} workload${workloadCount === 1 ? "" : "s"} extracted.`;
      const missingCount = drafts.reduce((count, line) => count + (line.missingFields?.length ?? 0), 0);
      setIntakeMessage(missingCount > 0
        ? `${extractedMessage} Complete the ${missingCount} missing field${missingCount === 1 ? "" : "s"} before saving.`
        : `${extractedMessage} Review the fields before saving.`);
    } catch (error) {
      setIntakeStatus("error");
      setIntakeMessage(error instanceof Error ? error.message : "AI intake failed. Enter the workload manually.");
    }
  }

  return (
    <section id="workload-form" className="mt-10 rounded-3xl border border-zinc-200 bg-white p-5 shadow-[0_24px_70px_-45px_rgba(24,24,27,0.45)] sm:p-8" aria-labelledby="workload-heading">
      <div className="flex flex-col gap-3 border-b border-zinc-100 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-indigo-600">Step 1 of 3</p>
          <h2 id="workload-heading" className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950">Describe your workloads</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">Add each recurring LLM workload to build an accurate picture of your current usage.</p>
        </div>
        <div className="rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-600">{lines.length} {lines.length === 1 ? "workload" : "workloads"}</div>
      </div>

      {restoreMessage && <p className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800" role="status">{restoreMessage}</p>}

      <div className="mt-6 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 sm:p-5">
        <label htmlFor="intake-description" className="block text-sm font-semibold text-zinc-900">Describe a workload in your own words</label>
        <IntakeModeNotice mode={intakeProviderMode} />
        <textarea id="intake-description" value={intakeDescription} maxLength={1500} disabled={!hydrated || isSaving || intakeStatus === "loading"} onChange={(event) => { setIntakeDescription(event.target.value); setIntakeStatus("idle"); setIntakeMessage(""); }} aria-describedby="intake-description-help" className="field-control mt-3 min-h-28 resize-y" placeholder="Example: We run 40,000 support chats each month..." />
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <span id="intake-description-help" className="text-xs text-zinc-500">{!hydrated ? "Preparing your saved workload…" : `${intakeDescription.length}/1500 characters${!canExtract ? " · Enter at least 10 characters to continue" : ""}`}</span>
          <button type="button" onClick={handleIntake} disabled={!hydrated || !canExtract || isSaving || intakeStatus === "loading"} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">{intakeButtonLabel}</button>
        </div>
        {intakeMessage && <p className={`mt-3 text-sm ${intakeStatus === "error" ? "text-red-700" : "text-indigo-800"}`} role={intakeStatus === "error" ? "alert" : "status"}>{intakeMessage}</p>}
      </div>

      <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
        {lines.map((line, index) => (
          <fieldset key={line.id} disabled={isSaving} className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-5 disabled:opacity-70">
            <legend className="sr-only">Workload {index + 1}</legend>
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">Workload {index + 1}</p>
                <p className="mt-1 text-sm text-zinc-600">Choose the model currently handling this traffic.</p>
              </div>
              <button type="button" onClick={() => removeLine(index)} disabled={lines.length === 1} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 transition hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Remove workload ${index + 1}`}>Remove</button>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <SelectField id={fieldId(index, "provider")} label={FIELD_LABELS.provider} value={line.provider ?? ""} options={PROVIDERS.map((provider) => ({ value: provider, label: provider }))} error={errors[`${index}.provider`]} onChange={(value) => updateProvider(index, value as WorkloadLine["provider"])} />
              <SelectField id={fieldId(index, "modelId")} label={FIELD_LABELS.modelId} value={line.modelId ?? ""} options={line.provider ? MODELS_BY_PROVIDER[line.provider].map((model) => ({ value: model.id, label: `${model.name} - ${model.tier}` })) : []} error={errors[`${index}.modelId`]} onChange={(value) => updateLine(index, "modelId", value)} />
              <NumberField id={fieldId(index, "monthlyRequests")} label={FIELD_LABELS.monthlyRequests} value={line.monthlyRequests} min={0} error={errors[`${index}.monthlyRequests`]} onChange={(value) => updateLine(index, "monthlyRequests", value)} />
              <NumberField id={fieldId(index, "averageInputTokens")} label={FIELD_LABELS.averageInputTokens} value={line.averageInputTokens} min={0} error={errors[`${index}.averageInputTokens`]} onChange={(value) => updateLine(index, "averageInputTokens", value)} />
              <NumberField id={fieldId(index, "averageOutputTokens")} label={FIELD_LABELS.averageOutputTokens} value={line.averageOutputTokens} min={0} error={errors[`${index}.averageOutputTokens`]} onChange={(value) => updateLine(index, "averageOutputTokens", value)} />
              <SelectField id={fieldId(index, "taskType")} label={FIELD_LABELS.taskType} value={line.taskType ?? ""} options={TASK_TYPES.map((task) => ({ value: task, label: task }))} error={errors[`${index}.taskType`]} onChange={(value) => updateLine(index, "taskType", value)} />
              <SelectField id={fieldId(index, "qualityRequirement")} label={FIELD_LABELS.qualityRequirement} value={line.qualityRequirement ?? ""} options={QUALITY_REQUIREMENTS.map((quality) => ({ value: quality, label: quality }))} error={errors[`${index}.qualityRequirement`]} onChange={(value) => updateLine(index, "qualityRequirement", value)} />
              <NumberField id={fieldId(index, "repeatedPrefixShare")} label={FIELD_LABELS.repeatedPrefixShare} value={line.repeatedPrefixShare} min={0} max={100} suffix="%" error={errors[`${index}.repeatedPrefixShare`]} onChange={(value) => updateLine(index, "repeatedPrefixShare", value)} />
              <NumberField id={fieldId(index, "eligibleRequests")} label={FIELD_LABELS.eligibleRequests} value={line.eligibleRequests} min={0} error={errors[`${index}.eligibleRequests`]} onChange={(value) => updateLine(index, "eligibleRequests", value)} />
            </div>
            {((line.missingFields?.length ?? 0) > 0 || (line.inferredFields?.length ?? 0) > 0) && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {line.missingFields && line.missingFields.length > 0 && <p><strong>Missing:</strong> {line.missingFields.map((field) => FIELD_LABELS[field]).join(", ")}</p>}
              {line.inferredFields && line.inferredFields.length > 0 && <p className={line.missingFields && line.missingFields.length > 0 ? "mt-1" : ""}><strong>Inferred—review:</strong> {line.inferredFields.map((field) => FIELD_LABELS[field]).join(", ")}</p>}
            </div>}
          </fieldset>
        ))}

        <div className="flex flex-col gap-3 border-t border-zinc-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <button type="button" onClick={addLine} disabled={isSaving} className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 transition hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50"><span className="text-lg leading-none">+</span> Add workload</button>
          <div className="flex items-center gap-4">
            <span className={`text-sm font-medium ${isValid ? "text-emerald-700" : "text-amber-700"}`} role="status">{isValid ? "All fields look good" : "Check highlighted fields"}</span>
            <button type="submit" disabled={isSaving || intakeStatus === "loading" || reportId !== null} className="rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800 disabled:cursor-wait disabled:opacity-50">{reportSubmitButtonLabel(isSaving, reportId)}</button>
          </div>
        </div>
        {calculationResult && reportId && <p className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">Report saved as {reportId}. Server-calculated results are displayed below.</p>}
      </form>
    </section>
  );
}

type SelectFieldProps = { id: string; label: string; value: string; options: Array<{ value: string; label: string }>; error?: string; onChange: (value: string) => void };

function SelectField({ id, label, value, options, error, onChange }: SelectFieldProps) {
  return <FieldShell id={id} label={label} error={error}><select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className="field-control"><option value="" disabled>Select {label.toLowerCase()}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></FieldShell>;
}

type NumberFieldProps = { id: string; label: string; value: number | null; min: number; max?: number; suffix?: string; error?: string; onChange: (value: number | null) => void };

function NumberField({ id, label, value, min, max, suffix, error, onChange }: NumberFieldProps) {
  return <FieldShell id={id} label={label} error={error}><div className="relative"><input id={id} type="number" value={value === null || Number.isNaN(value) ? "" : value} min={min} max={max} step="any" inputMode="decimal" onChange={(event) => onChange(event.target.value === "" ? null : Number(event.target.value))} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className="field-control pr-10" />{suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-400">{suffix}</span>}</div></FieldShell>;
}

function FieldShell({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return <div><label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-zinc-700">{label}</label>{children}{error && <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-red-700" role="alert">{error}</p>}</div>;
}
