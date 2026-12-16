# ARCHITECTURE.md — TokenWise System Architecture

> **Status:** Day 4 implementation documented. The AI intake and workload-form integration are implemented and verified with mocked external services. Results and form-to-cost-engine wiring remain future work. Blueprint details live in [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md).

---

## 1. System Diagram

```mermaid
flowchart TB
    Visitor["Visitor Browser (manual form + AI intake)"]
    App["Next.js App Router"]
    Form["WorkloadForm (editable drafts + localStorage)"]
    Intake["POST /api/intake"]
    Safety["Server intake safety (reservation + reconciliation)"]
    OpenAI["OpenAI Responses API (gpt-4.1-mini)"]
    DB["Supabase PostgreSQL RPCs"]
    CostEngine["Deterministic Cost Engine (pure TypeScript; not yet wired to form) "]

    Visitor --> App
    App --> Form
    Form --> Intake
    Intake --> Safety
    Safety --> DB
    Intake --> OpenAI
    Form -. "future results integration" .-> CostEngine
```

---

## 2. Data Flow (Plain-English Input to Final Report)

1. **Input Acquisition:**
   - Visitor can enter a plain-English description or fill out the multi-line manual workload form. Manual workload state is validated with the shared Zod schema and persisted in localStorage after hydration.
2. **AI Parsing & Validation:**
   - `POST /api/intake` validates the description, reserves the maximum configured request cost through Supabase RPCs, calls OpenAI Structured Outputs, validates usage and structured output with Zod, reconciles actual usage, and returns safe errors on refusal, timeout, incomplete output, or provider failure.
3. **Human Review:**
   - The form maps validated intake lines to editable drafts. Missing fields remain blank, inferred fields are marked for review, and the existing workload schema still gates saving.
4. **Deterministic Calculation:**
   - The pure TypeScript engine evaluates baseline cost and sequential optimization levers (Model Downgrade, Routing, Prompt Caching, Batch Pricing, Meterline 20% Committed Capacity) without double-counting, using verified pricing and quality metadata. The current form submission is not yet connected to this engine.
5. **Results, Lead Capture & Shareable Report (`TODO: Link results, /api/leads, /r/[id], /api/og/[id]`):**
   - Displays headline savings, per-line breakdown, top-3 model options, lever contribution chart, and threshold CTAs (`>$1,000/mo` vs `<$50/mo`).
   - Post-results lead capture stores email/metadata in Supabase `leads`, triggers Resend email, and links to a PII-stripped public `/r/[id]` URL with dynamic OG image.

---

## 3. Stack Justification

- **Next.js (App Router) + TypeScript:** Provides the current page, client workload form, and server route boundary.
- **Tailwind CSS:** Provides the existing responsive TokenWise form styling.
- **Supabase PostgreSQL:** Stores hashed-IP rate-limit records, daily spend reservations, and reconciliation state; atomic RPCs protect concurrent requests. Credentials remain server-side.
- **Zod:** Provides shared runtime validation for workload lines, intake requests/responses, provider/model relationships, provenance, and safety RPC responses.
- **Resend + Vercel:** `TODO: Document transactional email and serverless/OG deployment rationale.`

---

## 4. Bounding LLM Cost and Latency

- **Hard Daily Spend Cap (`<= $5.00/day`):** Before each OpenAI request, the server reserves the maximum configured input/output cost through an atomic Supabase RPC. Actual usage is reconciled afterward; reservation or reconciliation failure fails closed. The configured cap is $5 per UTC day.
- **Input & Output Token Bounds:** Descriptions are limited to 1,500 characters. Reservation covers the complete serialized request envelope, instructions, schema, and description. OpenAI uses `gpt-4.1-mini` with an 800 output-token limit and verified pricing of $0.40/$1.60 per million input/output tokens.
- **Per-IP Rate Limiting:** The applied Supabase RPC uses a hashed trusted proxy IP and enforces the configured 10-request per 15-minute window for intake. No `/api/leads` route is implemented.
- **Latency & Timeout Protection:** The OpenAI request timeout is 8 seconds and remains active through response-body parsing. Timeout and provider failures return safe errors while preserving manual form entry.

---

## 5. Scaling to 10,000 Reports per Day

`TODO: Analyze bottlenecks at 10,000 reports/day (~7 reports/min average, higher peak bursts) across:`
- Edge/Redis rate limiting vs. Postgres row contention
- Caching and CDN strategy for `/r/[id]` and `/api/og/[id]`
- Async email queue / retry resilience for Resend rate limits
- LLM intake budget & caching/prompt-deduplication strategy if AI intake volume scales alongside reports
- Database indexing, read replicas, and archival/partitioning of `reports` and `rate_limits`
