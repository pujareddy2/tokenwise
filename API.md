# TokenWise API reference

All API endpoints are implemented as Next.js App Router route handlers. JSON examples below are illustrative; the Zod schemas in `src/lib/` are authoritative. Responses do not include provider or database error details.

## `GET /api/health`

Returns `200` with `{ "status": "ok", "app": "tokenwise" }`. This is a process health response, not a Supabase/OpenAI connectivity check.

## `POST `

Accepts a natural-language description and returns validated structured workload drafts. This endpoint uses OpenAI only; it never calculates costs or recommendations.

### Request

```json
{ "description": "We run 20,000 chat requests each month..." }
```

`description` is trimmed and must contain 10–1,500 characters. The request uses strict OpenAI Structured Outputs; output is validated with Zod, including provider/model consistency, nullable missing fields, inferred/missing lists, and per-field provenance.

### Successful response (`200`)

```json
{
  "lines": [
    {
      "id": "intake-1",
      "provider": "OpenAI",
      "modelId": "gpt-6.2-sol",
      "monthlyRequests": 20000,
      "averageInputTokens": 900,
      "averageOutputTokens": null,
      "taskType": "Chat",
      "qualityRequirement": "good enough is fine",
      "repeatedPrefixShare": 20,
      "eligibleRequests": 0,
      "inferredFields": [],
      "missingFields": ["averageOutputTokens"],
      "provenance": { "provider": "user-provided" }
    }
  ],
  "warnings": []
}
```

The example abbreviates `provenance`: actual responses include a provenance value for every workload field. The server assigns `id`; the model does not. Missing values remain `null` for the user to complete.

### Errors

Errors have `{ "fallback": true, "code": "...", "message": "..." }` shape.

| HTTP | Codes | Meaning |
| --- | --- | --- |
| `400` | `invalid_request` | Invalid JSON or description outside schema bounds. |
| `422` | `model_refusal` | The model returned a refusal. |
| `429` | `rate_limited`, `daily_cap_reached` | Per-IP rate or daily spend limit denied the request. |
| `502` | `provider_error`, `incomplete_response`, `invalid_response` | Provider, completion, JSON, or output validation failure. |
| `503` | `ai_unavailable`, `safety_unavailable`, `reservation_failed`, `reconciliation_failed`, `request_limit_exceeded` | Missing configuration or safety/usage failure; output is not accepted. |
| `504` | `incomplete_response` | Provider timeout. |

The server reserves maximum cost before calling OpenAI and reconciles usage. The intake SQL RPC enforces a $5 USD daily ceiling and 10 calls per hashed IP in a 15-minute window. The model is `gpt-4.1-mini`; pricing is $0.40/$1.60 per million input/output tokens; the output limit is exactly 800 tokens. These are implementation constants, not request fields.

## `POST /api/reports`

Validates workload input, calculates on the server with the active catalogue, persists the server result, and returns its report UUID. Clients must not submit a cost result or financial values.

### Request

```json
{
  "workloads": [
    {
      "id": "workload-1",
      "provider": "OpenAI",
      "modelId": "gpt-6.2-sol",
      "monthlyRequests": 1000,
      "averageInputTokens": 1200,
      "averageOutputTokens": 500,
      "taskType": "Chat",
      "qualityRequirement": "good enough is fine",
      "repeatedPrefixShare": 25,
      "eligibleRequests": 100
    }
  ]
}
```

`workloads` must contain at least one strict `WorkloadLine`: all nine assignment fields plus its row `id`. Numeric constraints, valid provider/model pair, exact task/quality enums, and `eligibleRequests <= monthlyRequests` are checked server-side. Maximum body size is 64 KiB.

### Success (`201`)

Returns `{ "reportId": "<uuid>", "createdAt": "<ISO timestamp>", "result": <CostEngineResult> }`. `result` includes per-workload stages/savings/exclusions, aggregate totals, assumptions, and reconciliation data.

### Errors

| HTTP | Code | Meaning |
| --- | --- | --- |
| `400` | `invalid_request` | Malformed JSON, wrong content type, empty workloads, invalid fields, or client-supplied result fields. |
| `413` | `request_too_large` | Body exceeds 64 KiB. |
| `503` | `report_unavailable` | Calculation or persistence failed; no successful report is returned. |

All responses use `Cache-Control: no-store`.

## `POST /api/leads`

Associates a lead with an existing report, persists it, then attempts a one-time Resend confirmation. There is no GET/list lead endpoint.

### Request

```json
{
  "reportId": "<existing-report-uuid>",
  "email": "person@example.com",
  "companyName": "Example Co",
  "jobRole": "Engineering",
  "monthlySpendBand": "1k_10k"
}
```

`reportId` and valid email are required. Optional fields are `companyName` (1–120 chars), `jobRole` (1–100 chars), and `monthlySpendBand` (`under_1k`, `1k_10k`, `10k_50k`, or `over_50k`). The schema is strict; financial results and other unrecognized values are rejected. Maximum body size is 8 KiB.

### Success (`201`)

```json
{
  "success": true,
  "emailAccepted": true,
  "message": "Your details were saved, and the confirmation email was accepted for delivery."
}
```

If persistence succeeded but email is not configured or Resend does not confirm acceptance, the route still returns `201`, sets `emailAccepted` to `false`, and explains that the lead was saved but email was not accepted. `emailAccepted` is not a delivery/read receipt. Responses do not echo lead values.

### Errors

| HTTP | Code | Meaning |
| --- | --- | --- |
| `400` | `invalid_request` | Malformed JSON or invalid/missing fields. |
| `404` | `report_not_found` | The associated public report is unavailable. |
| `413` | `request_too_large` | Body exceeds 8 KiB. |
| `429` | `rate_limited` | Five lead attempts for this hashed IP in the current 15-minute window have been consumed. |
| `503` | `lead_unavailable` | Trusted IP, rate-limit RPC, or database persistence is unavailable. |

Rate-limit RPC failures fail closed. IP values use the trusted Vercel proxy header and are HMACed before storage.

## Public report routes

- `GET /reports/{id}` renders the saved report page. `{id}` must be a UUID. Invalid, absent, malformed, or unavailable reports use not-found behavior. It reads the saved server result; it does not recalculate.
- Next.js generates the report Open Graph image at `/reports/{id}/opengraph-image`. The image uses the public summary serializer and includes spend/savings totals only.
- `NEXT_PUBLIC_APP_URL` supplies canonical and share URLs. No public Supabase REST endpoint is exposed, and there is no public JSON report API.

The public serializer exposes a specific allowlist. It does not include email, phone, company/job data, IP/hash, request metadata, raw workload token inputs, or database records.
