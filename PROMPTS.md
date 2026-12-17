# AI Intake Prompt and Decisions

The only language-model task in the MVP is extracting workload data. The model does not calculate costs, choose an optimization, or generate recommendations. The current prompt and schema live in `src/lib/intake.ts`.

## System prompt

This is the exact `INTAKE_SYSTEM_PROMPT` string (one line in source):

```text
Extract one workload line for each distinct recurring workload described, including distinct task types or usage volumes; do not merge separate workloads into one line. If the description only specifies one workload, return one line. Return only the requested JSON structure. Never guess or calculate a value that is not explicitly supported by the description. Use null for every missing, ambiguous, or unverified workload field and list it in missingFields. Only use provider, modelId, taskType, and qualityRequirement values from the supplied allowed values. Do not invent model IDs. Set provenance to user-provided only when the value is explicit in the user's description, inferred only when the value is a clearly supported inference, and missing when the value is null. inferredFields must contain exactly the fields with inferred provenance. Do not include an id; the server assigns ids after validation.
```

## User input and provider request

The user prompt content is the validated, trimmed description itself; the server does not prepend a second natural-language template. `requestOpenAIResponse` sends the system and user `input_text` items with the strict `tokenwise_intake` JSON Schema to the Responses API. The request uses `gpt-4.1-mini` and `max_output_tokens: 800`.

`IntakeRequestSchema` accepts descriptions from 10 through 1,500 characters. `INTAKE_CONFIG.maxInputTokens` is an input reservation bound derived from the serialized fixed request envelope (including system instructions and JSON Schema) plus a conservative four-byte-per-character bound for the maximum description. Before sending, the same serialized request body is measured and rejected if it exceeds that reservation bound. This is a conservative byte-based proxy for the request-size reservation, not a provider tokenizer count.

## Output shape and validation

`IntakeModelResponseSchema` validates model output before the server adds IDs; `IntakeResponseSchema` validates the final response. Each line contains these nine workload values: provider, modelId, monthlyRequests, averageInputTokens, averageOutputTokens, taskType, qualityRequirement, repeatedPrefixShare, and eligibleRequests. Each may be null in model output when missing or ambiguous. The response also contains `inferredFields`, `missingFields`, and a `provenance` entry for every field, with values `user-provided`, `inferred`, or `missing`.

The schema restricts provider, task, and quality values to the existing workload enums; it checks that a selected model belongs to the selected provider, percentages are within 0-100, and eligible requests do not exceed monthly requests when both values are present. The UI keeps extracted values editable and requires the ordinary workload schema to pass before report creation. The AI output is not directly treated as a valid cost-engine input while required values are missing.

## Design decisions and fallback

- **No fabricated values:** absent, ambiguous, or unsupported values must be `null`, listed in `missingFields`, and marked `missing` in provenance. Supported but non-explicit inference must remain visibly `inferred`; it is not relabeled as user-provided.
- **Enum and relationship checks:** strict Structured Outputs constrain shape; Zod then checks ranges and provider/model consistency. The server assigns row IDs.
- **Bounded request:** model and pricing are centralized in `src/server/intake/config.ts`; the output cap is 800 and the fetch timeout is 8 seconds, including response-body parsing. Input and output price assumptions are $0.40 and $1.60 per million tokens.
- **Safety before provider access:** the server reserves maximum estimated request spend before calling OpenAI. Supabase applies the $5 USD daily budget and hashed-IP request limit. Missing safety configuration, denied/failed reservation, provider refusal/error/timeout, invalid output, or failed reconciliation results in a safe API error; it does not produce a usable extracted result. Manual workload entry remains available.
- **Separate deterministic work:** all cost and optimization calculations are performed by the deterministic cost engine, not by this prompt.

## Prompt iteration record

The repository does not contain a reliable record of specific failed prompt experiments or measured before/after results. No such history is asserted here. The current documented safeguards are based on the implemented prompt, schemas, route handling, and regression tests.
