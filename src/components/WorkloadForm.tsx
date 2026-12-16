"use client";

import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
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
type ErrorMap = Record<string, string>;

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

function getErrors(lines: WorkloadLine[]): ErrorMap {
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

function fieldId(rowIndex: number, field: FieldName) {
  return `workload-${rowIndex}-${field}`;
}

export function WorkloadForm() {
  const [lines, setLines] = useState<WorkloadLine[]>(() => [createDefaultWorkloadLine("line-1")]);
  const [hydrated, setHydrated] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState("");
  const errors = useMemo(() => getErrors(lines), [lines]);
  const isValid = Object.keys(errors).length === 0;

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
    if (hydrated) {
      try {
        window.localStorage.setItem(WORKLOAD_STORAGE_KEY, JSON.stringify(lines));
      } catch {
        // Storage may be unavailable or full; keep the form usable without persistence.
      }
    }
  }, [hydrated, lines]);

  function updateLine(index: number, field: FieldName, value: string | number) {
    setLines((current) => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, [field]: value } : line,
    ));
  }

  function updateProvider(index: number, provider: WorkloadLine["provider"]) {
    const firstModel = MODELS_BY_PROVIDER[provider][0];
    setLines((current) => current.map((line, lineIndex) =>
      lineIndex === index ? { ...line, provider, modelId: firstModel.id } : line,
    ));
  }

  function addLine() {
    setLines((current) => [...current, createDefaultWorkloadLine(`line-${Date.now()}-${current.length + 1}`)]);
  }

  function removeLine(index: number) {
    if (lines.length === 1) return;
    setLines((current) => current.filter((_, lineIndex) => lineIndex !== index));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRestoreMessage(isValid
      ? "Workload saved locally. Cost calculation will be added in the next step."
      : "Review the highlighted fields before continuing.");
  }

  return (
    <section className="mt-10 rounded-3xl border border-zinc-200 bg-white p-5 shadow-[0_24px_70px_-45px_rgba(24,24,27,0.45)] sm:p-8" aria-labelledby="workload-heading">
      <div className="flex flex-col gap-3 border-b border-zinc-100 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-indigo-600">Step 1 of 3</p>
          <h2 id="workload-heading" className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950">Describe your workloads</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">Add each recurring LLM workload to build an accurate picture of your current usage.</p>
        </div>
        <div className="rounded-full bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-600">{lines.length} {lines.length === 1 ? "workload" : "workloads"}</div>
      </div>

      {restoreMessage && <p className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3 text-sm text-indigo-800" role="status">{restoreMessage}</p>}

      <form className="mt-6 space-y-5" onSubmit={handleSubmit} noValidate>
        {lines.map((line, index) => (
          <fieldset key={line.id} className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 sm:p-5">
            <legend className="sr-only">Workload {index + 1}</legend>
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-500">Workload {index + 1}</p>
                <p className="mt-1 text-sm text-zinc-600">Choose the model currently handling this traffic.</p>
              </div>
              <button type="button" onClick={() => removeLine(index)} disabled={lines.length === 1} className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 transition hover:bg-white hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Remove workload ${index + 1}`}>Remove</button>
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <SelectField id={fieldId(index, "provider")} label={FIELD_LABELS.provider} value={line.provider} options={PROVIDERS.map((provider) => ({ value: provider, label: provider }))} error={errors[`${index}.provider`]} onChange={(value) => updateProvider(index, value as WorkloadLine["provider"])} />
              <SelectField id={fieldId(index, "modelId")} label={FIELD_LABELS.modelId} value={line.modelId} options={MODELS_BY_PROVIDER[line.provider].map((model) => ({ value: model.id, label: `${model.name} · ${model.tier}` }))} error={errors[`${index}.modelId`]} onChange={(value) => updateLine(index, "modelId", value)} />
              <NumberField id={fieldId(index, "monthlyRequests")} label={FIELD_LABELS.monthlyRequests} value={line.monthlyRequests} min={0} error={errors[`${index}.monthlyRequests`]} onChange={(value) => updateLine(index, "monthlyRequests", value)} />
              <NumberField id={fieldId(index, "averageInputTokens")} label={FIELD_LABELS.averageInputTokens} value={line.averageInputTokens} min={0} error={errors[`${index}.averageInputTokens`]} onChange={(value) => updateLine(index, "averageInputTokens", value)} />
              <NumberField id={fieldId(index, "averageOutputTokens")} label={FIELD_LABELS.averageOutputTokens} value={line.averageOutputTokens} min={0} error={errors[`${index}.averageOutputTokens`]} onChange={(value) => updateLine(index, "averageOutputTokens", value)} />
              <SelectField id={fieldId(index, "taskType")} label={FIELD_LABELS.taskType} value={line.taskType} options={TASK_TYPES.map((task) => ({ value: task, label: task }))} error={errors[`${index}.taskType`]} onChange={(value) => updateLine(index, "taskType", value)} />
              <SelectField id={fieldId(index, "qualityRequirement")} label={FIELD_LABELS.qualityRequirement} value={line.qualityRequirement} options={QUALITY_REQUIREMENTS.map((quality) => ({ value: quality, label: quality }))} error={errors[`${index}.qualityRequirement`]} onChange={(value) => updateLine(index, "qualityRequirement", value)} />
              <NumberField id={fieldId(index, "repeatedPrefixShare")} label={FIELD_LABELS.repeatedPrefixShare} value={line.repeatedPrefixShare} min={0} max={100} suffix="%" error={errors[`${index}.repeatedPrefixShare`]} onChange={(value) => updateLine(index, "repeatedPrefixShare", value)} />
              <NumberField id={fieldId(index, "eligibleRequests")} label={FIELD_LABELS.eligibleRequests} value={line.eligibleRequests} min={0} error={errors[`${index}.eligibleRequests`]} onChange={(value) => updateLine(index, "eligibleRequests", value)} />
            </div>
          </fieldset>
        ))}

        <div className="flex flex-col gap-3 border-t border-zinc-100 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <button type="button" onClick={addLine} className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-semibold text-zinc-800 transition hover:border-zinc-400 hover:bg-zinc-50"><span className="text-lg leading-none">+</span> Add workload</button>
          <div className="flex items-center gap-4">
            <span className={`text-sm font-medium ${isValid ? "text-emerald-700" : "text-amber-700"}`} role="status">{isValid ? "All fields look good" : "Check highlighted fields"}</span>
            <button type="submit" className="rounded-xl bg-zinc-950 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-zinc-800">Save workload</button>
          </div>
        </div>
      </form>
    </section>
  );
}

type SelectFieldProps = { id: string; label: string; value: string; options: Array<{ value: string; label: string }>; error?: string; onChange: (value: string) => void };

function SelectField({ id, label, value, options, error, onChange }: SelectFieldProps) {
  return <FieldShell id={id} label={label} error={error}><select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className="field-control"><option value="" disabled>Select {label.toLowerCase()}</option>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></FieldShell>;
}

type NumberFieldProps = { id: string; label: string; value: number; min: number; max?: number; suffix?: string; error?: string; onChange: (value: number) => void };

function NumberField({ id, label, value, min, max, suffix, error, onChange }: NumberFieldProps) {
  return <FieldShell id={id} label={label} error={error}><div className="relative"><input id={id} type="number" value={Number.isNaN(value) ? "" : value} min={min} max={max} step="any" inputMode="decimal" onChange={(event) => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : undefined} className="field-control pr-10" />{suffix && <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-zinc-400">{suffix}</span>}</div></FieldShell>;
}

function FieldShell({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return <div><label htmlFor={id} className="mb-1.5 block text-xs font-semibold text-zinc-700">{label}</label>{children}{error && <p id={`${id}-error`} className="mt-1.5 text-xs font-medium text-red-700" role="alert">{error}</p>}</div>;
}
