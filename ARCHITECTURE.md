# TokenWise Architecture

This document describes the implementation in the repository today. The Day 1 proposal is retained separately in [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md) as a historical blueprint.

## System map

```mermaid
flowchart TD
  Browser["Browser: WorkloadForm + localStorage"]
  Home["Next.js page /"]
  IntakeAPI["POST /api/intake"]
  ReportAPI["POST /api/reports"]
  LeadAPI["POST /api/leads"]
  PublicPage["GET /reports/[id]"]
  Engine["Deterministic cost engine"]
  Supabase["Supabase PostgREST + PostgreSQL RPC"]
  OpenAI["OpenAI Responses API"]
  Resend["Resend Email API"]

  Browser --> Home
  Home --> Browser
  Browser --> IntakeAPI
  IntakeAPI --> Supabase
  IntakeAPI --> OpenAI
  Browser --> ReportAPI
  ReportAPI --> Engine
  ReportAPI --> Supabase
  Browser --> LeadAPI
  LeadAPI --> Supabase
  LeadAPI --> Resend
  Browser --> PublicPage
  PublicPage --> Supabase
```

## Application structure

- `src/app/page.tsx` composes the home page and coordinates results state.
- `src/components/WorkloadForm.tsx` owns editable manual/AI workload rows, validation feedback, localStorage, AI request state, and report submission.
- `src/lib/workload.ts` defines providers, model choices, task/quality enums, and the shared Zod workload schema.
- `src/lib/cost-engine/` contains the pure deterministic engine, verified production pricing/tier catalogue, and result schema. It has no OpenAI/Supabase network call in its calculation path.
- `src/components/ResultsDashboard.tsx` presents the server-returned result and saved report ID; `PublicReportView.tsx` renders only the sanitized public DTO.
- `src/server/supabase.ts`, `src/server/reports/`, `src/server/intake/`, and `src/server/leads/` are server-only integration boundaries. Service-role credentials are never imported by client components.
- `src/app/api/` contains the intake, report, lead, and health route handlers. `src/app/reports/[id]/` contains the public report page, not-found view, and generated Open Graph image.

## Workload and AI intake flow

1. The browser starts with a manual workload row and restores/saves validated rows in localStorage after hydration. A user can also submit a description (10–1,500 characters) to `POST /api/intake`.
2. The intake route validates the request, requires `OPENAI_API_KEY`, obtains the trusted Vercel proxy IP, then reserves the maximum estimated OpenAI request cost through the atomic Supabase RPC before calling the provider.
3. `src/server/intake/config.ts` sets `gpt-4.1-mini`, $0.40 input/$1.60 output per million tokens, an 800 output-token ceiling, and a conservative request allowance derived from the serialized request template plus the maximum description byte bound.
4. `src/lib/intake.ts` sends the system prompt, user description, and strict JSON Schema to the Responses API using `fetch`. The 8-second abort remains active through body parsing. Refusals, incomplete/provider errors, malformed JSON, invalid usage, and invalid structured output are rejected with safe responses.
5. Valid extracted fields carry `user-provided`, `inferred`, or `missing` provenance. The server assigns row IDs. The client displays editable drafts; missing fields are not filled automatically. The original workload Zod schema must pass before report submission. AI intake never calculates cost or chooses recommendations.
6. Actual token usage is reconciled against the reservation. Reservation and reconciliation failures fail closed. SQL enforces a $5 USD daily intake spend cap and a 10-request-per-IP-hash/15-minute intake limit. IP hashing uses `TOKENWISE_INTAKE_IP_HASH_SECRET`; raw IPs are not persisted.

If intake is unavailable or fails, the manual editor remains available.

## Deterministic calculation and results

The browser submits validated workload lines—not financial results—to `POST /api/reports`. The server validates again, calls `calculateCostEngine()` with the active verified catalogue and authoritative quality-tier records, and persists the resulting snapshot. Only the result returned by that API is shown as the saved report.

The engine’s ordered waterfall is:

1. **Baseline:** current-model input/output list price.
2. **Downgrade:** cheapest verified candidate whose task-specific tier satisfies the selected quality requirement; cross-provider candidates are allowed.
3. **Routing:** assumed 40% easy traffic to a cheaper verified small-tier model and 60% to the primary, only when quality allows it. “Must stay frontier” disables routing; routing is disabled if primary is already small or no cheaper small model qualifies.
4. **Caching:** applied only where verified cache data and the required workload-level write-token volume are available. Unknown write volume is not inferred from repeated-prefix share. Verified zero write price does not require a write volume.
5. **Batch:** discounts only explicitly eligible components; cache/batch overlap follows verified catalogue metadata, otherwise stacking is not assumed.
6. **Meterline:** assignment assumption of a flat 20% off eligible post-batch spend, applied once.

Each stage consumes the previous stage’s result, separating lever savings and avoiding double counting. The engine reconciles raw aggregate baseline, optimized cost, and lever savings before rounding displayed totals. Its result includes exclusions and assumptions when data or eligibility is insufficient. Annual savings are the returned monthly savings multiplied by 12.

Pricing records are in `src/lib/cost-engine/catalogue.ts`; evidence is documented in `PRICING_SOURCES.md` and `MODEL_TIERS.md`. The catalogue is intentionally partial. Gemini 3.8 Flash’s promotional record expires after 2026-12-31; the active accessor removes it from 2027-01-01 until replacement pricing is verified. The form’s full model list does not imply every model has calculable verified pricing.

## Report persistence and public sharing

`POST /api/reports` stores server-validated workload input and the server-calculated result in `tokenwise_reports`. The table is RLS-enabled with no anonymous/authenticated policy; service-role transport stays in `src/server/supabase.ts`.

After persistence, the dashboard retains the returned UUID. Sharing builds an absolute URL from `NEXT_PUBLIC_APP_URL`; it does not create a new report. The public `/reports/[id]` page validates the UUID and fetches the saved snapshot on the server. A dedicated Zod serializer exposes only report summary, workload task/model names, selected model information, stage contributions, and fixed assumptions/disclaimers. It does not return the raw row or lead data. Missing/invalid records use not-found behavior. The Open Graph image is generated with Next.js `ImageResponse` from that safe summary; the page does not recalculate costs.

Public UUID URLs act as bearer links: anyone holding the URL can see the sanitized report. Authentication, expiration, and revocation are not implemented.

## Lead capture and email

The result dashboard displays a small lead form after a persisted report is available. It collects required email plus optional company, job role, and monthly spend band. The UI explains the one-time use and does not subscribe the user to marketing.

`POST /api/leads` accepts only the report ID and lead fields, validates them with Zod, applies an atomic 5-per-15-minute limiter, confirms the associated report exists, and inserts the lead into the private `tokenwise_leads` table. The lead migration also creates a private HMAC-IP rate-limit table; raw IP is never written. A unique report/email index prevents duplicate rows.

Only after persistence does the server call Resend using native `fetch`. A successful HTTP response with a provider message ID is reported as `emailAccepted: true`; this means provider acceptance, not proof of inbox delivery. Missing configuration or provider failure leaves the lead saved and returns `emailAccepted: false` with a safe message. Lead rows are never included by the public-report serializer or public route.

## API endpoints

Request and response schemas, body limits, and status/error behavior are documented in [API.md](./API.md).

## Security and data handling

- The report route treats client input as workload data only and computes all authoritative prices/results on the server.
- OpenAI, Supabase service-role, Resend, and IP-HMAC values are server-only. No secrets belong in `NEXT_PUBLIC_*` variables.
- Trusted client IP is taken from the Vercel proxy header; database rate-limit records contain HMACs, not raw addresses.
- Intake spend reservation is atomic and occurs before provider access; inability to reserve/reconcile prevents accepting AI results.
- Report and lead tables use RLS and have no public policies. Public report reads are mediated by a server route and allowlist serializer, not anonymous Supabase access.
- Lead data is stored separately from report snapshots and is never returned in public report responses or metadata.
- API errors are sanitized; provider/database error bodies and credentials are not returned to clients.

## Migration status and runtime verification

Apply migrations in timestamp order on a new database. The report migration was reported as applied by the operator, but no live migration-state query was performed here. The lead migration `20261216000002_tokenwise_leads.sql` was not applied during implementation. See the status notes and setup instructions in [README.md](./README.md).
