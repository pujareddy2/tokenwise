import { INTAKE_SYSTEM_PROMPT, OPENAI_INTAKE_JSON_SCHEMA } from "@/lib/intake";

// Server-only intake configuration. The 1,500-character request bound is kept
// by IntakeRequestSchema; the input-token ceiling below also includes the full
// serialized request envelope, instructions, and Structured Outputs schema.
const INPUT_USD_PER_MILLION_TOKENS = 0.4;
const OUTPUT_USD_PER_MILLION_TOKENS = 1.6;
const MODEL = "gpt-4.1-mini";
const MAX_DESCRIPTION_CHARACTERS = 1_500;
const MAX_OUTPUT_TOKENS = 800;

const requestTemplate = {
  model: MODEL,
  max_output_tokens: MAX_OUTPUT_TOKENS,
  input: [
    { role: "system", content: [{ type: "input_text", text: INTAKE_SYSTEM_PROMPT }] },
    { role: "user", content: [{ type: "input_text", text: "" }] },
  ],
  text: { format: { type: "json_schema", name: "tokenwise_intake", strict: true, schema: OPENAI_INTAKE_JSON_SCHEMA } },
};

// Four bytes per accepted UTF-16 character is a conservative UTF-8 bound.
const MAX_DESCRIPTION_BYTES = MAX_DESCRIPTION_CHARACTERS * 4;
const FIXED_REQUEST_BYTES = new TextEncoder().encode(JSON.stringify(requestTemplate)).length;

export const INTAKE_CONFIG = {
  model: MODEL,
  maxInputTokens: FIXED_REQUEST_BYTES + MAX_DESCRIPTION_BYTES,
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  pricing: {
    inputUsdPerMillionTokens: INPUT_USD_PER_MILLION_TOKENS,
    outputUsdPerMillionTokens: OUTPUT_USD_PER_MILLION_TOKENS,
    inputUsdPer1kTokens: INPUT_USD_PER_MILLION_TOKENS / 1_000,
    outputUsdPer1kTokens: OUTPUT_USD_PER_MILLION_TOKENS / 1_000,
  },
} as const;
