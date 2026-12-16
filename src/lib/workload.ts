import { z } from "zod";

export const PROVIDERS = [
  "OpenAI",
  "Anthropic",
  "Google Gemini",
  "Mistral",
  "DeepSeek",
  "Groq hosted open-weight",
] as const;

export type Provider = (typeof PROVIDERS)[number];

export const TASK_TYPES = [
  "Chat",
  "Classification/Extraction",
  "Summarisation",
  "Code Generation",
  "RAG/Q&A",
  "Agentic/Multi-step",
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const QUALITY_REQUIREMENTS = [
  "must stay frontier",
  "good enough is fine",
  "cheapest that works",
] as const;

export type QualityRequirement = (typeof QUALITY_REQUIREMENTS)[number];

type ModelOption = {
  id: string;
  name: string;
  tier: "flagship" | "mid-tier" | "smallest";
};

// IDs and names mirror the GA entries in research/model-catalogue.csv.
export const MODELS_BY_PROVIDER: Record<Provider, ModelOption[]> = {
  OpenAI: [
    { id: "gpt-6.3-astra", name: "GPT-6.3 Astra", tier: "flagship" },
    { id: "gpt-6.2-sol", name: "GPT-6.2 Sol", tier: "mid-tier" },
    { id: "gpt-6.1-terra", name: "GPT-6.1 Terra", tier: "mid-tier" },
    { id: "gpt-6-luna", name: "GPT-6 Luna", tier: "smallest" },
  ],
  Anthropic: [
    { id: "claude-fable-5-2", name: "Claude Fable 5.2", tier: "flagship" },
    { id: "claude-opus-5-5", name: "Claude Opus 5.5", tier: "flagship" },
    { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", tier: "mid-tier" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5", tier: "smallest" },
  ],
  "Google Gemini": [
    { id: "gemini-4-carbon", name: "Gemini 4 Carbon", tier: "flagship" },
    { id: "gemini-4-neon", name: "Gemini 4 Neon", tier: "flagship" },
    { id: "gemini-4-hydrogen", name: "Gemini 4 Hydrogen", tier: "mid-tier" },
    { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", tier: "mid-tier" },
    { id: "gemini-3.1-flash-lite", name: "Gemini 3.1 Flash-Lite", tier: "smallest" },
  ],
  Mistral: [
    { id: "mistral-large-4-0", name: "Mistral Large 4", tier: "flagship" },
    { id: "mistral-small-4-0-26-03", name: "Mistral Small 4", tier: "mid-tier" },
    { id: "ministral-3-3b-25-12", name: "Ministral 3 (3B)", tier: "smallest" },
  ],
  DeepSeek: [
    { id: "deepseek-v4-pro", name: "DeepSeek-V4-Pro", tier: "flagship" },
    { id: "deepseek-flash", name: "DeepSeek-Flash", tier: "mid-tier" },
  ],
  "Groq hosted open-weight": [
    { id: "openai/gpt-oss-120b", name: "OpenAI GPT-OSS 120B", tier: "flagship" },
    { id: "meta-llama/llama-4-maverick-17b-128e-instruct", name: "Meta Llama 4 Maverick 17B-128E", tier: "mid-tier" },
    { id: "openai/gpt-oss-20b", name: "OpenAI GPT-OSS 20B", tier: "smallest" },
    { id: "meta-llama/llama-4-scout-17b-16e-instruct", name: "Meta Llama 4 Scout 17B-16E", tier: "smallest" },
  ],
};

export const WorkloadLineSchema = z
  .object({
    id: z.string().min(1),
    provider: z.enum(PROVIDERS),
    modelId: z.string().min(1, "Select a model"),
    monthlyRequests: z.number().finite().min(0, "Enter 0 or more requests"),
    averageInputTokens: z.number().finite().min(0, "Enter 0 or more tokens"),
    averageOutputTokens: z.number().finite().min(0, "Enter 0 or more tokens"),
    taskType: z.enum(TASK_TYPES),
    qualityRequirement: z.enum(QUALITY_REQUIREMENTS),
    repeatedPrefixShare: z.number().finite().min(0).max(100, "Use a percentage from 0 to 100"),
    eligibleRequests: z.number().finite().min(0, "Enter 0 or more requests"),
  })
  .superRefine((line, context) => {
    if (!MODELS_BY_PROVIDER[line.provider].some((model) => model.id === line.modelId)) {
      context.addIssue({ code: "custom", path: ["modelId"], message: "Choose a model from the selected provider" });
    }
    if (line.eligibleRequests > line.monthlyRequests) {
      context.addIssue({ code: "custom", path: ["eligibleRequests"], message: "Cannot exceed monthly requests" });
    }
  });

export type WorkloadLine = z.infer<typeof WorkloadLineSchema>;
export const WorkloadLinesSchema = z.array(WorkloadLineSchema).min(1);

export function createDefaultWorkloadLine(id: string): WorkloadLine {
  return {
    id,
    provider: "OpenAI",
    modelId: "gpt-6.3-astra",
    monthlyRequests: 40000,
    averageInputTokens: 1200,
    averageOutputTokens: 500,
    taskType: "Chat",
    qualityRequirement: "good enough is fine",
    repeatedPrefixShare: 35,
    eligibleRequests: 0,
  };
}

export const WORKLOAD_STORAGE_KEY = "tokenwise-workload-v1";
