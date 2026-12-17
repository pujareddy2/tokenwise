import { z } from "zod";
import { MODELS_BY_PROVIDER, PROVIDERS, QUALITY_REQUIREMENTS, TASK_TYPES } from "@/lib/workload";

export const INTAKE_FIELD_NAMES = [
  "provider",
  "modelId",
  "monthlyRequests",
  "averageInputTokens",
  "averageOutputTokens",
  "taskType",
  "qualityRequirement",
  "repeatedPrefixShare",
  "eligibleRequests",
] as const;

export type IntakeFieldName = (typeof INTAKE_FIELD_NAMES)[number];

const PROVENANCE_VALUES = ["user-provided", "inferred", "missing"] as const;
const provenanceSchema = z.enum(PROVENANCE_VALUES);
const provenanceShape = {
  provider: provenanceSchema,
  modelId: provenanceSchema,
  monthlyRequests: provenanceSchema,
  averageInputTokens: provenanceSchema,
  averageOutputTokens: provenanceSchema,
  taskType: provenanceSchema,
  qualityRequirement: provenanceSchema,
  repeatedPrefixShare: provenanceSchema,
  eligibleRequests: provenanceSchema,
};

const nullableNumber = z.number().finite().min(0).nullable();
const intakeLineShape = {
  provider: z.enum(PROVIDERS).nullable(),
  modelId: z.string().min(1).nullable(),
  monthlyRequests: nullableNumber,
  averageInputTokens: nullableNumber,
  averageOutputTokens: nullableNumber,
  taskType: z.enum(TASK_TYPES).nullable(),
  qualityRequirement: z.enum(QUALITY_REQUIREMENTS).nullable(),
  repeatedPrefixShare: z.number().finite().min(0).max(100).nullable(),
  eligibleRequests: nullableNumber,
  inferredFields: z.array(z.enum(INTAKE_FIELD_NAMES)).max(INTAKE_FIELD_NAMES.length),
  missingFields: z.array(z.enum(INTAKE_FIELD_NAMES)).max(INTAKE_FIELD_NAMES.length),
  provenance: z.object(provenanceShape),
};

function validateIntakeLine(
  line: z.infer<z.ZodObject<typeof intakeLineShape>>,
  context: z.RefinementCtx,
) {
  for (const field of INTAKE_FIELD_NAMES) {
    const value = line[field];
    const isMissing = line.missingFields.includes(field);
    const isInferred = line.inferredFields.includes(field);
    const provenance = line.provenance[field];

    if (value === null && !isMissing) {
      context.addIssue({ code: "custom", path: ["missingFields"], message: `${field} must be listed as missing when null` });
    }
    if (value !== null && isMissing) {
      context.addIssue({ code: "custom", path: ["missingFields"], message: `${field} cannot be listed as missing when provided` });
    }
    if (value === null && isInferred) {
      context.addIssue({ code: "custom", path: ["inferredFields"], message: `${field} cannot be inferred when null` });
    }
    if (value === null && provenance !== "missing") {
      context.addIssue({ code: "custom", path: ["provenance", field], message: `${field} must have missing provenance when null` });
    }
    if (value !== null && provenance === "missing") {
      context.addIssue({ code: "custom", path: ["provenance", field], message: `${field} cannot have missing provenance when provided` });
    }
    if (isInferred !== (provenance === "inferred")) {
      context.addIssue({ code: "custom", path: ["provenance", field], message: `${field} provenance must match inferredFields` });
    }
  }

  if (line.provider === null && line.modelId !== null) {
    context.addIssue({ code: "custom", path: ["modelId"], message: "modelId requires a provider" });
  }
  if (line.provider !== null && line.modelId !== null && !MODELS_BY_PROVIDER[line.provider].some((model) => model.id === line.modelId)) {
    context.addIssue({ code: "custom", path: ["modelId"], message: "modelId is not in the selected provider catalogue" });
  }
  if (line.monthlyRequests !== null && line.eligibleRequests !== null && line.eligibleRequests > line.monthlyRequests) {
    context.addIssue({ code: "custom", path: ["eligibleRequests"], message: "Cannot exceed monthlyRequests" });
  }
}

const IntakeModelLineSchema = z.object(intakeLineShape).superRefine(validateIntakeLine);

export const IntakeRequestSchema = z.object({
  description: z.string().trim().min(10, "description must be at least 10 characters").max(1500, "description must be at most 1500 characters"),
});

export const IntakeModelResponseSchema = z.object({
  lines: z.array(IntakeModelLineSchema).min(1).max(20),
  warnings: z.array(z.string().min(1)).max(20),
});

const IntakeOutputLineSchema = z.object({
  id: z.string().min(1),
  ...intakeLineShape,
}).superRefine((line, context) => validateIntakeLine(line, context));

export const IntakeResponseSchema = z.object({
  lines: z.array(IntakeOutputLineSchema).min(1).max(20),
  warnings: z.array(z.string().min(1)).max(20),
  providerMode: z.enum(["openai", "mock"]).default("openai"),
});

export const IntakeErrorResponseSchema = z.object({
  fallback: z.literal(true),
  code: z.enum(["invalid_request", "safety_unavailable", "rate_limited", "daily_cap_reached", "reservation_failed", "reconciliation_failed", "request_limit_exceeded", "ai_unavailable", "provider_error", "model_refusal", "incomplete_response", "invalid_response"]),
  message: z.string().min(1),
});

export type IntakeRequest = z.infer<typeof IntakeRequestSchema>;
export type IntakeResponse = z.infer<typeof IntakeResponseSchema>;

export const INTAKE_SYSTEM_PROMPT = `Extract one workload line for each distinct recurring workload described, including distinct task types or usage volumes; do not merge separate workloads into one line. If the description only specifies one workload, return one line. Return only the requested JSON structure. Never guess or calculate a value that is not explicitly supported by the description. Use null for every missing, ambiguous, or unverified workload field and list it in missingFields. Only use provider, modelId, taskType, and qualityRequirement values from the supplied allowed values. Do not invent model IDs. Set provenance to user-provided only when the value is explicit in the user's description, inferred only when the value is a clearly supported inference, and missing when the value is null. inferredFields must contain exactly the fields with inferred provenance. Do not include an id; the server assigns ids after validation.`;

export const OPENAI_INTAKE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    lines: {
      type: "array",
      minItems: 1,
      maxItems: 20,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          provider: { type: ["string", "null"], enum: [...PROVIDERS, null] },
          modelId: { type: ["string", "null"] },
          monthlyRequests: { type: ["number", "null"] },
          averageInputTokens: { type: ["number", "null"] },
          averageOutputTokens: { type: ["number", "null"] },
          taskType: { type: ["string", "null"], enum: [...TASK_TYPES, null] },
          qualityRequirement: { type: ["string", "null"], enum: [...QUALITY_REQUIREMENTS, null] },
          repeatedPrefixShare: { type: ["number", "null"] },
          eligibleRequests: { type: ["number", "null"] },
          inferredFields: { type: "array", items: { type: "string", enum: [...INTAKE_FIELD_NAMES] }, maxItems: INTAKE_FIELD_NAMES.length },
          missingFields: { type: "array", items: { type: "string", enum: [...INTAKE_FIELD_NAMES] }, maxItems: INTAKE_FIELD_NAMES.length },
          provenance: {
            type: "object",
            additionalProperties: false,
            properties: Object.fromEntries(INTAKE_FIELD_NAMES.map((field) => [field, { type: "string", enum: [...PROVENANCE_VALUES] }])),
            required: [...INTAKE_FIELD_NAMES],
          },
        },
        required: [...Object.keys(intakeLineShape)],
      },
    },
    warnings: { type: "array", items: { type: "string" }, maxItems: 20 },
  },
  required: ["lines", "warnings"],
} as const;

export class IntakeProviderError extends Error {
  constructor(
    public readonly reason: "timeout" | "network" | "invalid_json" | "http" | "input_limit_exceeded",
    public readonly diagnostics: {
      httpStatus?: number;
      providerCode?: string;
      providerType?: string;
      contentType?: string;
      safeMessage?: string;
    } = {},
  ) {
    super(reason);
    this.name = "IntakeProviderError";
  }
}

const SAFE_PROVIDER_CODES = new Set([
  "invalid_api_key",
  "model_not_found",
  "insufficient_quota",
  "rate_limit_exceeded",
  "unsupported_value",
  "unsupported_parameter",
  "context_length_exceeded",
  "server_error",
]);

const SAFE_PROVIDER_TYPES = new Set([
  "authentication_error",
  "invalid_request_error",
  "permission_error",
  "rate_limit_error",
  "insufficient_quota",
  "server_error",
]);

function getSafeProviderError(responseBody: string, status: number) {
  let code: string | undefined;
  let type: string | undefined;
  try {
    const parsed: unknown = JSON.parse(responseBody);
    if (parsed && typeof parsed === "object" && "error" in parsed) {
      const error = (parsed as { error?: unknown }).error;
      if (error && typeof error === "object") {
        const providerError = error as { code?: unknown; type?: unknown };
        if (typeof providerError.code === "string" && SAFE_PROVIDER_CODES.has(providerError.code)) code = providerError.code;
        if (typeof providerError.type === "string" && SAFE_PROVIDER_TYPES.has(providerError.type)) type = providerError.type;
      }
    }
  } catch {
    // Non-JSON gateway errors are intentionally represented only by status/content type.
  }

  const safeMessage = code === "invalid_api_key" || status === 401
    ? "Provider authentication was rejected."
    : code === "model_not_found" || status === 404
      ? "The configured provider model or endpoint was not found."
      : code === "insufficient_quota" || code === "rate_limit_exceeded" || status === 429
        ? "The provider reported a quota or rate limit error."
        : status >= 500
          ? "The provider returned a server error."
          : "The provider rejected the request.";

  return { providerCode: code ?? "unclassified", providerType: type ?? "unclassified", safeMessage };
}

type IntakeFetch = typeof fetch;

export async function requestOpenAIResponse(options: {
  apiKey: string;
  model: string;
  description: string;
  maxInputTokens?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  fetchImpl?: IntakeFetch;
}): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8_000);
  const fetchImpl = options.fetchImpl ?? fetch;
  const requestBody = {
    model: options.model,
    ...(options.maxOutputTokens === undefined ? {} : { max_output_tokens: options.maxOutputTokens }),
    input: [
      { role: "system", content: [{ type: "input_text", text: INTAKE_SYSTEM_PROMPT }] },
      { role: "user", content: [{ type: "input_text", text: options.description }] },
    ],
    text: { format: { type: "json_schema", name: "tokenwise_intake", strict: true, schema: OPENAI_INTAKE_JSON_SCHEMA } },
  };
  const serializedBody = JSON.stringify(requestBody);
  if (options.maxInputTokens !== undefined && new TextEncoder().encode(serializedBody).length > options.maxInputTokens) {
    clearTimeout(timeout);
    throw new IntakeProviderError("input_limit_exceeded");
  }

  try {
    const response = await fetchImpl("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${options.apiKey}` },
      body: serializedBody,
      signal: controller.signal,
    });

    let responseText: string;
    try {
      responseText = await Promise.race([
        response.text(),
        new Promise<never>((_, reject) => {
          if (controller.signal.aborted) {
            reject(new IntakeProviderError("timeout"));
            return;
          }
          controller.signal.addEventListener("abort", () => reject(new IntakeProviderError("timeout")), { once: true });
        }),
      ]);
    } catch (error) {
      if (error instanceof IntakeProviderError) throw error;
      if (error instanceof Error && error.name === "AbortError") throw new IntakeProviderError("timeout");
      throw new IntakeProviderError("network", {
        httpStatus: response.status,
        contentType: response.headers.get("content-type") ?? "none",
        safeMessage: "The provider response body could not be read.",
      });
    }

    const responseDiagnostics = {
      httpStatus: response.status,
      contentType: response.headers.get("content-type") ?? "none",
    };
    if (!response.ok) {
      throw new IntakeProviderError("http", {
        ...responseDiagnostics,
        ...getSafeProviderError(responseText.slice(0, 8_192), response.status),
      });
    }

    try {
      return JSON.parse(responseText) as unknown;
    } catch {
      throw new IntakeProviderError("invalid_json", {
        ...responseDiagnostics,
        safeMessage: "The provider returned a successful response that was not valid JSON.",
      });
    }
  } catch (error) {
    if (error instanceof IntakeProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw new IntakeProviderError("timeout");
    throw new IntakeProviderError("network");
  } finally {
    clearTimeout(timeout);
  }
}

export function extractOutputText(payload: unknown): { text?: string; refusal: boolean } {
  if (!payload || typeof payload !== "object") return { refusal: false };
  const response = payload as { output_text?: unknown; output?: unknown };
  let outputText: string | undefined;
  let refusal = false;

  if (Array.isArray(response.output)) {
    for (const item of response.output) {
      if (!item || typeof item !== "object") continue;
      const content = (item as { content?: unknown }).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (!part || typeof part !== "object") continue;
        const typedPart = part as { type?: unknown; text?: unknown };
        if (typedPart.type === "refusal") refusal = true;
        if (typedPart.type === "output_text" && typeof typedPart.text === "string") outputText = typedPart.text;
      }
    }
  }

  if (refusal) return { refusal: true };
  if (outputText) return { text: outputText, refusal: false };
  if (typeof response.output_text === "string") return { text: response.output_text, refusal: false };
  return { refusal: false };
}

