import { MODELS_BY_PROVIDER, PROVIDERS, QUALITY_REQUIREMENTS, TASK_TYPES } from "@/lib/workload";
import { INTAKE_FIELD_NAMES, IntakeModelResponseSchema, IntakeResponseSchema, type IntakeFieldName } from "@/lib/intake";

const WORKLOAD_MARKER = /\b(?:additionally|furthermore|another\s+workload|we\s+also\s+(?:generate|run|process|handle|have))\b/gi;
const NUMBER = String.raw`([0-9][0-9,]*(?:\.[0-9]+)?)`;

function firstNumber(text: string, pattern: RegExp): number | null {
  const match = pattern.exec(text);
  if (!match) return null;
  const value = Number(match[1].replaceAll(",", ""));
  return Number.isFinite(value) ? value : null;
}

function exactChoice<T extends string>(text: string, choices: readonly T[]): T | null {
  const normalized = text.toLowerCase();
  return choices.find((choice) => normalized.includes(choice.toLowerCase())) ?? null;
}

function modelMatch(text: string) {
  return Object.entries(MODELS_BY_PROVIDER)
    .flatMap(([provider, models]) => models.map((model) => ({ provider: provider as (typeof PROVIDERS)[number], model })))
    .sort((left, right) => Math.max(right.model.id.length, right.model.name.length) - Math.max(left.model.id.length, left.model.name.length))
    .find(({ model }) => text.includes(model.id.toLowerCase()) || text.includes(model.name.toLowerCase()));
}

function classifyTask(text: string): (typeof TASK_TYPES)[number] | null {
  if (/customer\s+support|support\s+(?:conversation|chat)|question-answer|q&a|knowledge\s+base|retrieval\b/i.test(text)) return "RAG/Q&A";
  if (/document\s+summar|summar(?:y|ise|ize)|digest(?:s)?|condens(?:e|ing)/i.test(text)) return "Summarisation";
  if (/technical\s+code\s+explanation|code\s+(?:generation|explanation)|programming|software\s+development/i.test(text)) return "Code Generation";
  if (/classification|extraction|extract(?:s|ing)?\s+(?:data|fields)|label(?:s|ing)/i.test(text)) return "Classification/Extraction";
  if (/rag|retrieval[- ]augmented/i.test(text)) return "RAG/Q&A";
  if (/agentic|multi[- ]step|tool\s+calling|workflow\s+automation/i.test(text)) return "Agentic/Multi-step";
  return exactChoice(text, TASK_TYPES);
}

function classifyQuality(text: string): (typeof QUALITY_REQUIREMENTS)[number] | null {
  if (/must\s+stay\s+frontier|frontier|high[- ]quality|highest\s+quality|excellent\s+quality/i.test(text)) return "must stay frontier";
  if (/medium(?:[- ]quality)?|moderate\s+quality|good\s+enough|balanced\s+quality/i.test(text)) return "good enough is fine";
  if (/cheapest|lowest[- ]cost|low[- ]cost|cost[- ]sensitive|price[- ]sensitive/i.test(text)) return "cheapest that works";
  return exactChoice(text, QUALITY_REQUIREMENTS);
}

function extractRepeatedPrefixShare(text: string): number | null {
  return firstNumber(text, /([0-9]+(?:\.[0-9]+)?)\s*%\s*(?:of\s+)?(?:the\s+)?(?:input\s+)?(?:tokens?|context|prefix)(?:\s+is|\s+are)?\s+(?:repeated|cached)/i)
    ?? firstNumber(text, /(?:repeated|cached)\s+(?:input\s+)?(?:tokens?|context|prefix)\s*(?:share|is|are)?\s*([0-9]+(?:\.[0-9]+)?)\s*%/i)
    ?? firstNumber(text, /(?:repeated|cached)\s+input(?:\s+prefix)?\s*([0-9]+(?:\.[0-9]+)?)\s*%/i)
    ?? firstNumber(text, /([0-9]+(?:\.[0-9]+)?)\s*%\s+(?:of\s+)?(?:the\s+)?(?:repeated|cached)\s+input/i)
    ?? firstNumber(text, /input\s+(?:prefix\s+)?share\s*(?:is|of|:)?\s*([0-9]+(?:\.[0-9]+)?)\s*%/i);
}

function extractEligibleRequests(text: string, monthlyRequests: number | null): number | null {
  if (/cannot\s+wait|can't\s+wait|must\s+respond\s+(?:immediately|quickly)|quick\s+responses?|real[- ]time|not\s+eligible\s+for\s+(?:a\s+)?24[- ]hour/i.test(text)) return 0;
  if (/24[- ]hour\s+(?:delay|wait)|(?:can|could|may|is)\s+(?:tolerate|wait|be\s+delayed)|eligible\s+to\s+wait|batch[- ]eligible|wait\s+up\s+to\s+24/i.test(text)) return monthlyRequests;

  return firstNumber(text, new RegExp(String.raw`${NUMBER}\s+requests?\s+(?:are\s+)?(?:eligible\s+to\s+wait|can\s+wait)\s+(?:up\s+to\s+)?24\s+hours?`, "i"));
}

function splitWorkloads(description: string): string[] {
  const marked = description.replace(WORKLOAD_MARKER, "\n\n$&");
  return marked
    .split(/\n\s*\n/)
    .map((segment) => segment.replace(WORKLOAD_MARKER, "").trim())
    .filter(Boolean);
}

function parseWorkloadSegment(segment: string) {
  const text = segment.toLowerCase();
  const matchedModel = modelMatch(text);
  const providerByName = exactChoice(text, PROVIDERS);
  const provider = providerByName ?? matchedModel?.provider ?? null;
  const monthlyRequests = firstNumber(text, /([0-9][0-9,]*(?:\.[0-9]+)?)(?:\s+\w+){0,8}\s+(?:requests?|conversations?|messages?|calls?|tickets?|prompts?|summaries|explanations)\s*(?:(?:per|a|each|every)\s*)?(?:monthly|month)\b/i);

  const values: Record<IntakeFieldName, unknown> = {
    provider,
    modelId: matchedModel && provider === matchedModel.provider ? matchedModel.model.id : null,
    monthlyRequests,
    averageInputTokens: firstNumber(text, new RegExp(String.raw`${NUMBER}\s*(?:average\s+)?input\s+tokens?(?:\s*(?:per|/)\s*request)?`, "i"))
      ?? firstNumber(text, new RegExp(String.raw`(?:uses?|has|with|of)\s+(?:around\s+|approximately\s+)?${NUMBER}\s+input\s+tokens?`, "i")),
    averageOutputTokens: firstNumber(text, new RegExp(String.raw`${NUMBER}\s*(?:average\s+)?output\s+tokens?(?:\s*(?:per|/)\s*request)?`, "i"))
      ?? firstNumber(text, new RegExp(String.raw`(?:generates?|produces?|returns?|with)\s+(?:around\s+|approximately\s+)?${NUMBER}\s+output\s+tokens?`, "i")),
    taskType: classifyTask(text),
    qualityRequirement: classifyQuality(text),
    repeatedPrefixShare: extractRepeatedPrefixShare(text),
    eligibleRequests: extractEligibleRequests(text, monthlyRequests),
  };

  const inferredFields: IntakeFieldName[] = matchedModel && !providerByName ? ["provider"] : [];
  const missingFields = INTAKE_FIELD_NAMES.filter((field) => values[field] === null);
  const provenance = Object.fromEntries(INTAKE_FIELD_NAMES.map((field) => [
    field,
    values[field] === null ? "missing" : inferredFields.includes(field) ? "inferred" : "user-provided",
  ])) as Record<IntakeFieldName, "user-provided" | "inferred" | "missing">;

  return { ...values, inferredFields, missingFields, provenance };
}

function extractMockData(description: string) {
  const lines = splitWorkloads(description).map(parseWorkloadSegment);
  const usefulInformation = lines.some((line) => INTAKE_FIELD_NAMES.some((field) => line[field] !== null));
  if (!usefulInformation) throw new Error("Development mock extraction could not identify workload information. Add a workload type, monthly request volume, or token counts.");

  return {
    lines,
    warnings: ["Development mock extraction is deterministic pattern matching, not an AI result. Review and complete every field before calculating."],
  };
}

/** Creates a clearly-marked, schema-validated development-only mock response. */
export function createMockIntakeResponse(description: string, candidate: unknown = extractMockData(description)) {
  const parsedModel = IntakeModelResponseSchema.safeParse(candidate);
  if (!parsedModel.success) throw new Error("Development mock data failed intake schema validation.");

  const parsedResponse = IntakeResponseSchema.safeParse({
    lines: parsedModel.data.lines.map((line, index) => ({ id: `mock-intake-${index + 1}`, ...line })),
    warnings: parsedModel.data.warnings,
    providerMode: "mock",
  });
  if (!parsedResponse.success) throw new Error("Development mock response failed intake schema validation.");
  return parsedResponse.data;
}
