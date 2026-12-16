# ARCHITECTURE.md — TokenWise System Architecture

> **Status:** Initial template. Blueprint details live in [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md). Replace `TODO` placeholders once implementation is complete and verified.

---

## 1. System Diagram

```mermaid
flowchart TB
    %% TODO: Replace this placeholder with the final verified Mermaid architecture diagram
    %% reflecting actual implemented routes, services, database tables, and external providers.
    Visitor["Visitor Browser (TODO: UI Components & localStorage)"]
    App["Next.js App Router (TODO: Pages & API Routes)"]
    CostEngine["Deterministic Cost Engine (TODO: Pure TypeScript)"]
    IntakeLLM["Plain-English Intake LLM (TODO: Bounded <= $5/day)"]
    DB["Supabase PostgreSQL (TODO: reports, leads, rate_limits, llm_daily_spend)"]
    Email["Resend Email (TODO: Report Link Delivery)"]

    Visitor --> App
    App --> CostEngine
    App --> IntakeLLM
    App --> DB
    App --> Email
```

---

## 2. Data Flow (Plain-English Input to Final Report)

1. **Input Acquisition (`TODO: Link implemented intake components`):**
   - Visitor enters plain-English description or fills out the multi-line manual workload form (persisted across reloads).
2. **AI Parsing & Validation (`TODO: Link /api/intake implementation`):**
   - Server enforces per-IP rate limit, max input length, and atomic daily spend reservation (`<= $5/day`), calls LLM for structured JSON, validates with Zod, flags inferred fields, and falls back to manual form on any failure.
3. **Human Review Step (`TODO: Link review UI`):**
   - Visitor inspects and edits extracted fields (with inferred markers visible) before any calculation runs.
4. **Deterministic Calculation (`TODO: Link cost engine modules`):**
   - Pure TypeScript engine evaluates baseline cost and sequential optimization levers (Model Downgrade, Routing, Prompt Caching, Batch Pricing, Meterline 20% Committed Capacity) without double-counting, using server-side official pricing only.
5. **Results, Lead Capture & Shareable Report (`TODO: Link results, /api/leads, /r/[id], /api/og/[id]`):**
   - Displays headline savings, per-line breakdown, top-3 model options, lever contribution chart, and threshold CTAs (`>$1,000/mo` vs `<$50/mo`).
   - Post-results lead capture stores email/metadata in Supabase `leads`, triggers Resend email, and links to a PII-stripped public `/r/[id]` URL with dynamic OG image.

---

## 3. Stack Justification

- **Next.js (App Router) + TypeScript:** `TODO: Document final justification after implementation.`
- **Tailwind CSS + shadcn/ui:** `TODO: Document UI & Lighthouse accessibility/performance rationale.`
- **Supabase PostgreSQL:** `TODO: Document relational schema, RLS, and atomic RPC rationale.`
- **Zod:** `TODO: Document shared runtime/compile-time validation across intake, forms, and APIs.`
- **Resend + Vercel:** `TODO: Document transactional email and serverless/OG deployment rationale.`

---

## 4. Bounding LLM Cost and Latency

- **Hard Daily Spend Cap (`<= $5.00/day`):** `TODO: Document implemented SpendGuardService reservation/reconciliation logic and exact cap-exhausted user experience.`
- **Input & Output Token Bounds:** `TODO: Document max character length, max output tokens, and model choice.`
- **Per-IP Rate Limiting:** `TODO: Document exact window/limit on both /api/intake and /api/leads.`
- **Latency & Timeout Protection:** `TODO: Document request timeout duration and manual-form fallback trigger.`

---

## 5. Scaling to 10,000 Reports per Day

`TODO: Analyze bottlenecks at 10,000 reports/day (~7 reports/min average, higher peak bursts) across:`
- Edge/Redis rate limiting vs. Postgres row contention
- Caching and CDN strategy for `/r/[id]` and `/api/og/[id]`
- Async email queue / retry resilience for Resend rate limits
- LLM intake budget & caching/prompt-deduplication strategy if AI intake volume scales alongside reports
- Database indexing, read replicas, and archival/partitioning of `reports` and `rate_limits`
