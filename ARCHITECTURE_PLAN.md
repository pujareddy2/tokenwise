# ARCHITECTURE_PLAN.md — TokenWise System Architecture

> **Historical document:** This is the original pre-implementation blueprint, not a description of the current stack or completed behavior. For the implementation as it exists now, see [ARCHITECTURE.md](./ARCHITECTURE.md). Planned tools and integrations below (including shadcn/ui, React Testing Library, Playwright, and GitHub Actions) are not implied to be installed or implemented.

**Project:** TokenWise (LLM Cost Optimizer for Meterline)  
**Status:** Architectural Blueprint (Pre-Implementation)  
**Source of Truth:** [DAY1_REQUIREMENTS.md](file:///c:/Desktop/projects/llm/DAY1_REQUIREMENTS.md) and Original Round 1 Assignment Brief  
**Target Stack:** Next.js (App Router) · TypeScript · Tailwind CSS · shadcn/ui · Supabase PostgreSQL · Zod · Resend · Vercel · Vitest · React Testing Library · Playwright · GitHub Actions

---

## 1. Architectural Philosophy & Assignment Alignment

TokenWise is intentionally designed as a **modular monolith** inside a single Next.js App Router codebase—avoiding microservices, separate backend servers, message queues, or complex abstractions.

### Why This Architecture Fits This Assignment
1. **Six-Day Delivery & Maintainability:** A single TypeScript repository keeps shared Zod schemas, deterministic pricing logic, UI components, API handlers, and tests in one place, minimizing integration friction and bug surface area within a 6-day build window.
2. **Strict Separation of AI vs. Deterministic Logic:** The plain-English LLM intake lives in an isolated server module (`src/server/intake/`) behind a strict daily spend guard, while the deterministic cost engine (`src/lib/cost-engine/`) has zero network, SDK, or LLM imports.
3. **Server-Authoritative Pricing & Security:** Pricing data lives in an immutable, source-cited TypeScript catalogue (`src/data/models.ts`) separate from calculation functions. All persisted reports, lead captures, and OG images are computed server-side from raw workload inputs—never from frontend-supplied prices.
4. **Zero-PII Public Growth Loop:** Public shareable reports (`reports` table) are structurally separated from private lead data (`leads` table), making accidental PII leakage impossible by schema design.
5. **Performance & Lighthouse Targets:** Server-rendered landing/share pages, minimal client JavaScript, and lightweight SVG/CSS charts protect Mobile Lighthouse targets (Performance ≥ 85, Accessibility ≥ 90, Best Practices ≥ 90).

---

## 2. System Architecture Diagram

```mermaid
flowchart TB
    User["Visitor Browser (React / Tailwind / shadcn-ui / localStorage)"]

    subgraph Vercel["Vercel Platform (Next.js App Router)"]
        Pages["App Pages: / (Calculator & Results), /r/[id] (Public Report)"]
        API_Intake["POST /api/intake (Plain-English AI Parser)"]
        API_Reports["POST /api/reports (Authoritative Calc & Save)"]
        API_Leads["POST /api/leads (Lead Capture & Email Trigger)"]
        API_OG["GET /api/og/[id] (next/og Dynamic PNG)"]

        subgraph ServerServices["Server-Only Services"]
            SpendGuard["SpendGuardService ($5/day Atomic Cap)"]
            RateLimit["RateLimitService (Per-IP Limiter)"]
            IntakeSvc["IntakeService (LLM + Zod + Timeout)"]
            ReportSvc["ReportService (Sanitized Public DTO)"]
            LeadSvc["LeadService (Lead Persistence)"]
            EmailSvc["EmailService (Resend Client)"]
        end

        subgraph PureDomain["Pure Deterministic Domain (Zero AI / Zero Network)"]
            Schemas["Zod Workload & API Schemas"]
            PricingCat["Pricing Catalogue (src/data/models.ts)"]
            TierMatrix["Model Quality-Tier Matrix (src/data/tiers.ts)"]
            CostEngine["CostEngine (5-Lever Non-Double-Counting Math)"]
        end
    end

    subgraph External["External Managed Services"]
        LLM["LLM Provider API (Structured JSON Output)"]
        Supabase["Supabase PostgreSQL (reports, leads, rate_limits, llm_daily_spend)"]
        Resend["Resend API (Transactional Report Email)"]
    end

    User -->|"1. Browse / Edit / Persist locally"| Pages
    User -->|"2. Plain-English text"| API_Intake
    User -->|"3. Validated workload lines"| API_Reports
    User -->|"4. Post-results email + optional company"| API_Leads
    Social["X / Slack / LinkedIn Crawlers"] -->|"5. Fetch link preview"| Pages
    Social -->|"6. Fetch 1200x630 PNG"| API_OG

    API_Intake --> RateLimit
    API_Intake --> SpendGuard
    API_Intake --> IntakeSvc
    IntakeSvc -->|"Structured JSON"| LLM
    IntakeSvc -->|"Validate & mark inferred"| Schemas

    API_Reports --> Schemas
    API_Reports --> CostEngine
    API_Reports --> ReportSvc
    CostEngine --> PricingCat
    CostEngine --> TierMatrix

    API_Leads --> RateLimit
    API_Leads --> Schemas
    API_Leads --> LeadSvc
    API_Leads --> EmailSvc

    RateLimit --> Supabase
    SpendGuard --> Supabase
    ReportSvc --> Supabase
    LeadSvc --> Supabase
    API_OG --> ReportSvc
    EmailSvc --> Resend
```

---

## 3. Application Data Flow

### Flow A: Plain-English Intake → Editable Review → Deterministic Calculation
1. Visitor types a plain-English workload description (max 1,500 chars) on `/` and clicks **Parse Workload**.
2. Browser posts `{ description }` to `POST /api/intake`.
3. `RateLimitService` checks the client IP against `rate_limits` in Supabase (`10 requests / 15 min`).
4. `SpendGuardService` checks and atomically reserves the worst-case request budget against `llm_daily_spend` in Supabase (`hard cap <= $5.00/day`).
5. `IntakeService` calls the configured LLM provider with an `8s` `AbortController` timeout and strict JSON/structured-output instructions, then validates the response with `IntakeResponseSchema` (Zod).
6. Actual token cost is reconciled into `llm_daily_spend`.
7. **On success:** API returns structured `WorkloadLineDraft[]` with explicit `inferredFields: string[]` metadata per line. The UI displays these in the **Review & Edit** panel with `"Inferred"` badges before any cost is calculated.
8. **On failure (timeout, invalid JSON, Zod error, rate limit, or $5/day cap reached):** API returns a structured fallback code (`503` / `429` / `422`), and the frontend smoothly switches to the manual multi-line form with a clear banner explaining why.

### Flow B: Manual Entry → Reload Persistence → Authoritative Report & Results
1. Users entering manually (or after reviewing AI-extracted lines) edit their 7 fields per workload line. Form state automatically syncs to `localStorage` (`tokenwise_workload_v1`) so page reloads never wipe progress.
2. When the user clicks **Calculate Savings**:
   - The UI runs the pure `CostEngine` (`src/lib/cost-engine/`) locally for instant feedback *or* submits raw workload inputs (never prices) to `POST /api/reports` to generate an authoritative calculation and unique shareable `reportId` (`/r/[id]`).
   - `POST /api/reports` validates the workload lines with Zod, executes `CostEngine` on the server using `src/data/models.ts` and `src/data/tiers.ts`, stores the **PII-free** snapshot in Supabase `reports`, and returns `{ reportId, shareUrl, results }`.
3. The Results view renders:
   - Headline KPIs (Current monthly spend, Optimised monthly spend, Annual savings)
   - Per-line breakdown (`current → recommended → savings` + 1-sentence reason)
   - Top-3 model comparison per line (price, tier, trade-off)
   - Lever contribution chart (Downgrade, Caching, Batch, Routing, Meterline 20% committed capacity)
   - Threshold CTA: **> $1,000/mo** → prominent Meterline call CTA; **$50–$1,000/mo** → save/share report + Meterline info; **< $50/mo or optimal** → honest confirmation + *"Notify me when prices drop"* email capture.

### Flow C: Post-Results Lead Capture & Transactional Email
1. Only after results are displayed, the user can submit their email (+ optional company name, role, spend band, and CTA intent) to `POST /api/leads`.
2. `RateLimitService` checks IP limits (`5 submissions / 15 min`).
3. `LeadService` verifies the referenced `reportId` exists in `reports` (or creates the PII-free report first from validated workload lines) and inserts the lead row into `leads` (`report_id` FK).
4. `EmailSvc` dispatches a transactional email via **Resend** containing the savings headline and clickable public link `https://<domain>/r/[id]`.
5. If Resend experiences a transient failure, the lead remains safely persisted in Supabase and the UI returns a graceful non-blocking notice while logging the email status.

### Flow D: Public Shareable URL & Dynamic OG Preview
1. Anyone visiting `GET /r/[id]` hits a Next.js Server Component that queries **only** the `reports` table (never `leads`).
2. `generateMetadata()` injects Open Graph and Twitter/X tags pointing `og:image` and `twitter:image` to `GET /api/og/[id]`.
3. Crawlers (X, Slack, LinkedIn, HN) request `GET /api/og/[id]`, which generates a `1200×630` PNG via `next/og` showing total monthly/annual savings, baseline vs. optimized spend, and model count—zero email or company name ever rendered.

---

## 4. Proposed Folder Structure

```text
tokenwise/
├── .github/
│   └── workflows/
│       └── ci.yml                       # Lint, typecheck, Vitest/RTL, build verification
├── public/
│   └── favicon.ico
├── src/
│   ├── app/
│   │   ├── layout.tsx                   # Root layout, accessible fonts, metadata defaults
│   │   ├── page.tsx                     # Landing + AI/Manual Workload Input + Results experience
│   │   ├── r/
│   │   │   └── [id]/
│   │   │       └── page.tsx             # Public PII-stripped shareable report + OG/Twitter metadata
│   │   └── api/
│   │       ├── intake/
│   │       │   └── route.ts             # POST: Plain-English LLM intake (rate-limited + $5/day cap)
│   │       ├── reports/
│   │       │   └── route.ts             # POST: Validate workload, run server CostEngine, persist public report
│   │       ├── leads/
│   │       │   └── route.ts             # POST: Rate-limited lead capture + Resend transactional email
│   │       └── og/
│   │           └── [id]/
│   │               └── route.tsx        # GET: Dynamic 1200x630 PNG OG image (next/og)
│   ├── components/
│   │   ├── ui/                          # shadcn/ui primitives (Button, Input, Select, Badge, Card, etc.)
│   │   ├── layout/                      # Header, Footer, Brand framing
│   │   ├── intake/
│   │   │   ├── PlainEnglishIntake.tsx   # Natural-language input + fallback alert handling
│   │   │   ├── ReviewExtractedLines.tsx # Editable review step with "Inferred" badges
│   │   │   └── WorkloadForm.tsx         # Multi-line manual editor + localStorage persistence
│   │   └── results/
│   │       ├── HeadlineMetrics.tsx      # Current/mo, Optimised/mo, Annual savings cards
│   │       ├── LeverBreakdownChart.tsx  # Lightweight accessible SVG/CSS contribution chart
│   │       ├── LineBreakdownCard.tsx    # Per-line diff, 1-sentence reason, top-3 models table
│   │       ├── ThresholdCtaBanner.tsx   # >$1000 Meterline CTA / <$50 honest price-drop alert
│   │       ├── LeadCaptureForm.tsx      # Post-results email + optional metadata form
│   │       └── ShareReportBar.tsx       # Copy public URL + social share buttons
│   ├── data/
│   │   ├── models.ts                    # Canonical pricing catalogue (>=6 providers x 3 tiers)
│   │   └── tiers.ts                     # Quality-tier matrix per task type + benchmark citations
│   ├── lib/
│   │   ├── schemas/
│   │   │   ├── workload.ts              # Canonical Zod schemas (WorkloadLine, IntakeResponse)
│   │   │   ├── report.ts                # Report & Lead request/response Zod schemas
│   │   │   └── env.ts                   # Server env var validation (Zod)
│   │   ├── cost-engine/
│   │   │   ├── index.ts                 # Public orchestrator (pure TypeScript, zero network/AI)
│   │   │   ├── baseline.ts              # Baseline monthly spend calculator
│   │   │   ├── levers.ts                # Downgrade, Caching, Batch, Routing, Meterline 20%
│   │   │   ├── candidates.ts            # Top-3 model ranking & trade-off text builder
│   │   │   └── types.ts                 # Pure cost engine domain types
│   │   └── utils.ts                     # Currency/token formatters, cn() helper
│   └── server/
│       ├── db/
│       │   └── supabase.ts              # Server-only Supabase client (service role key)
│       ├── security/
│       │   ├── rate-limit.ts            # Per-IP sliding/fixed-window rate limiter
│       │   └── spend-guard.ts           # Atomic <= $5.00/day LLM budget reservation & ledger
│       ├── intake/
│       │   ├── prompt.ts                # System/user prompt constants (mirrored in PROMPTS.md)
│       │   └── parse-workload.ts        # LLM API call, AbortController timeout, Zod validation
│       ├── reports/
│       │   └── report-service.ts        # Persist report & fetch strictly sanitized PublicReportDTO
│       ├── leads/
│       │   └── lead-service.ts          # Persist lead row linked to report_id
│       └── email/
│           └── resend-service.ts        # Resend transactional email builder & sender
├── tests/
│   ├── unit/
│   │   ├── cost-engine.test.ts          # >= 5 tests incl. non-double-counting proof
│   │   ├── intake-schema.test.ts        # >= 2 tests for valid/invalid LLM JSON outputs
│   │   └── report-sanitization.test.ts  # Proves PII stripping on PublicReportDTO
│   ├── components/
│   │   ├── workload-form.test.tsx       # RTL tests: multi-line editing, persistence, inferred badges
│   │   └── results-thresholds.test.tsx  # RTL tests: >$1000 CTA vs <$50 honest message
│   └── e2e/
│       └── calculator.spec.ts           # Playwright E2E flow (manual calc, share URL, fallback)
├── supabase/
│   └── migrations/
│       └── 001_initial_schema.sql       # Versioned Postgres DDL, RPCs, indexes, RLS
├── DAY1_REQUIREMENTS.md
├── ARCHITECTURE_PLAN.md
├── README.md                            # Required deliverables (to be authored across Days 1–6)
├── ARCHITECTURE.md
├── BUILD_LOG.md
├── RETRO.md
├── TESTS.md
├── PRICING_SOURCES.md
├── MODEL_TIERS.md
├── PROMPTS.md
├── GTM.md
├── UNIT_ECONOMICS.md
├── CUSTOMER_CONVERSATIONS.md
├── LANDING_COPY.md
├── METRICS.md
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 5. API Endpoint Table

| Endpoint | Method | Purpose | Abuse & Auth Controls | Request Schema (Zod) | Response |
|---|---|---|---|---|---|
| `/api/intake` | `POST` | Parse plain-English workload via server-side LLM into structured lines + `inferredFields`. | Per-IP rate limit (`10/15m`); max input `1,500` chars; `8s` timeout; atomic `<= $5/day` spend cap. Public (no login). | `{ description: string (10..1500) }` | `200 { lines, inferredFields, warnings }` or `422/429/503 { fallback: true, reason }` |
| `/api/reports` | `POST` | Authoritatively compute deterministic cost breakdown from workload inputs and persist PII-free public report. | Per-IP rate limit (`30/15m`); max `20` workload lines; ignores any client-supplied prices. Public (no login). | `{ lines: WorkloadLine[] }` | `201 { reportId, shareUrl, result }` or `400 { error }` |
| `/api/leads` | `POST` | Save lead (email + optional company, role, spend band, intent) linked to `reportId` and email report link via Resend. | Per-IP rate limit (`5/15m`); email format + max field lengths; verifies/creates report server-side. Public (no login). | `{ email, reportId?, lines?, companyName?, role?, spendBand?, intent }` | `201 { leadId, reportId, shareUrl, emailSent }` or `400/429 { error }` |
| `/api/og/[id]` | `GET` | Dynamically render `1200×630` PNG Open Graph image showing headline savings & workload summary. | Reads `reports` only (no PII); CDN cache headers (`public, max-age=86400`); graceful fallback card if ID missing. | Path param `id` (UUID/nanoid) | `200 image/png` |

*(Note: `/r/[id]` is a Next.js App Router Server Component page rather than a JSON API endpoint, querying `ReportService.getPublicReport(id)` directly on the server.)*

---

## 6. Core Data Models

### 6.1 Workload Data Model (`src/lib/schemas/workload.ts`)
- `TaskType`: `'chat' | 'classification_extraction' | 'summarisation' | 'code_generation' | 'rag_qa' | 'agentic_multi_step'`
- `QualityRequirement`: `'must_stay_frontier' | 'good_enough' | 'cheapest_that_works'`
- `WorkloadLine`:
  - `id: string`
  - `label: string` (e.g., `"Support bot"`, max 80 chars)
  - `providerId: ProviderId` (`'openai' | 'anthropic' | 'google' | 'mistral' | 'deepseek' | 'groq' | ...`)
  - `modelId: string` (validated against canonical catalogue)
  - `requestsPerMonth: number` (integer, `1` to `1_000_000_000`)
  - `avgInputTokens: number` (integer, `1` to `2_000_000`)
  - `avgOutputTokens: number` (integer, `1` to `200_000`)
  - `taskType: TaskType`
  - `qualityRequirement: QualityRequirement`
  - `repeatedPrefixShare: number` (`0` to `1`, representing `0%–100%`)
  - `batchEligibleShare: number` (`0` to `1`, representing `0%–100%`)
- `IntakeLineDraft`: Extends `WorkloadLine` with `inferredFields: Array<keyof WorkloadLine>` and `confidenceNote?: string` so the UI clearly highlights every field the LLM guessed before calculation.

### 6.2 Pricing Catalogue Structure (`src/data/models.ts`)
Separated completely from calculation logic so pricing updates require zero math code changes:
- `ModelPricingSpec`:
  - `modelId: string`
  - `providerId: ProviderId`
  - `displayName: string`
  - `tierBucket: 'flagship' | 'mid' | 'small'` (guarantees >= 6 providers × 3 tiers = >= 18 models)
  - `pricingPerMillionTokens`:
    - `inputUsd: number`
    - `outputUsd: number`
    - `cacheWriteUsd: number | null` (null if provider/model does not offer prompt caching)
    - `cacheReadUsd: number | null`
    - `batchDiscountRate: number` (`0` if unsupported, e.g., `0.5` for 50% batch discount)
    - `batchAppliesToCachedTokens: boolean` (models exact provider stacking semantics)
  - `supportsRoutingTarget: boolean`
  - `sourceUrl: string` (must match `PRICING_SOURCES.md`)
  - `lastCheckedDate: string` (`YYYY-MM-DD`)

### 6.3 Model Quality-Tier Structure (`src/data/tiers.ts`)
Maps every model across all 6 task types (`MODEL_TIERS.md` is the human-readable justification):
- `ModelTaskCapability`:
  - `modelId: string`
  - `taskType: TaskType`
  - `qualityTier: 'frontier' | 'mid' | 'small'` (mapped cleanly to `must_stay_frontier` → requires `'frontier'`, `good_enough` → allows `'frontier' | 'mid'`, `cheapest_that_works` → allows `'frontier' | 'mid' | 'small'`)
  - `benchmarkSourceUrl: string`
  - `tradeOffNote: string` (used in the Results Top-3 model comparison table)

---

## 7. Database Schema (Supabase PostgreSQL)

All tables enable **Row Level Security (RLS)** with **no public `anon` read/write policies**. All database access occurs exclusively through Next.js server routes/pages using `SUPABASE_SERVICE_ROLE_KEY`.

```sql
-- 1. Public shareable reports (STRICTLY ZERO PII)
CREATE TABLE public.reports (
    id TEXT PRIMARY KEY,                          -- Short URL-safe nanoid (e.g. 10-12 chars)
    workload_snapshot JSONB NOT NULL,             -- Validated WorkloadLine[]
    result_snapshot JSONB NOT NULL,               -- Authoritative CostEngineResult
    current_monthly_usd NUMERIC(12, 2) NOT NULL,
    optimised_monthly_usd NUMERIC(12, 2) NOT NULL,
    annual_savings_usd NUMERIC(12, 2) NOT NULL,
    catalog_version TEXT NOT NULL,                -- Tracks pricing snapshot date
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_reports_created_at ON public.reports (created_at DESC);

-- 2. Private lead capture records (NEVER queried by /r/[id] or /api/og/[id])
CREATE TABLE public.leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id TEXT NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
    email TEXT NOT NULL,
    company_name TEXT,
    role TEXT,
    monthly_spend_band TEXT,
    cta_intent TEXT NOT NULL CHECK (cta_intent IN ('save_report', 'meterline_call', 'price_alert')),
    email_delivery_status TEXT NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_leads_report_id ON public.leads (report_id);
CREATE INDEX idx_leads_created_at ON public.leads (created_at DESC);

-- 3. Per-IP sliding/fixed window rate limits (shared across serverless instances)
CREATE TABLE public.rate_limits (
    bucket_key TEXT PRIMARY KEY,                  -- e.g. "intake:<hashed_ip>:<window_epoch>"
    request_count INTEGER NOT NULL DEFAULT 1,
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_rate_limits_expires_at ON public.rate_limits (expires_at);

-- 4. Hard daily spend cap ledger for LLM intake (<= $5.00 / UTC day)
CREATE TABLE public.llm_daily_spend (
    spend_date DATE PRIMARY KEY DEFAULT CURRENT_DATE,
    reserved_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
    actual_usd NUMERIC(10, 6) NOT NULL DEFAULT 0,
    request_count INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

### Atomic Spend Reservation & Rate-Limit RPCs
Because Vercel runs stateless serverless functions that can execute concurrently, checking spend in application memory or with non-atomic `SELECT` + `UPDATE` would create race conditions:
- `reserve_llm_budget(p_date DATE, p_reserve_usd NUMERIC, p_daily_limit NUMERIC) RETURNS BOOLEAN`: Executes an atomic `INSERT ... ON CONFLICT DO UPDATE` checking `(actual_usd + reserved_usd + p_reserve_usd) <= p_daily_limit`. If false, returns `false` immediately without invoking the LLM.
- `reconcile_llm_budget(p_date DATE, p_reserved_usd NUMERIC, p_actual_usd NUMERIC)`: Releases the reservation and adds actual token cost once the LLM responds (or releases reservation on failure).
- `increment_rate_limit(p_bucket_key TEXT, p_limit INTEGER, p_ttl_seconds INTEGER) RETURNS BOOLEAN`: Atomically increments and checks limit in a single Postgres statement.

---

## 8. Backend Service Responsibilities

| Service | File Path | Responsibilities |
|---|---|---|
| **CostEngine** | `src/lib/cost-engine/` | Pure deterministic math: baseline cost, sequential 5-lever calculation, non-double-counting enforcement, top-3 candidates, 1-sentence reason strings, and threshold flags (`> $1,000`, `< $50`). Zero network/AI calls. |
| **IntakeService** | `src/server/intake/parse-workload.ts` | Formats bounded system/user prompt, calls LLM provider with `8s` timeout & `max_tokens` cap, extracts JSON, validates against `IntakeResponseSchema`, computes actual token cost. |
| **SpendGuardService** | `src/server/security/spend-guard.ts` | Enforces hard `$5.00/day` cap via Supabase atomic reservation (`reserve_llm_budget` / `reconcile_llm_budget`); fails closed if DB check fails so spend cannot exceed `$5/day`. |
| **RateLimitService** | `src/server/security/rate-limit.ts` | Hashes visitor IP (with server salt or raw ephemeral bucket) and enforces per-endpoint request caps via Supabase RPC. |
| **ReportService** | `src/server/reports/report-service.ts` | Validates workload lines, executes `CostEngine` server-side, generates ID, stores PII-free snapshot in `reports`, and returns strictly typed `PublicReportDTO`. |
| **LeadService** | `src/server/leads/lead-service.ts` | Validates lead payload, ensures parent `report_id` exists, stores lead in `leads`, updates email delivery status. |
| **EmailService** | `src/server/email/resend-service.ts` | Sends transactional HTML/text email via Resend with report summary and shareable link; catches errors gracefully so lead storage succeeds even if email fails. |
| **OGImageService** | `src/app/api/og/[id]/route.tsx` | Queries `ReportService.getPublicReport(id)` and renders a `1200×630` PNG card via `next/og`. |

---

## 9. Cost Engine Architecture (Deterministic & Non-Double-Counting)

### Strict Separation & Integrity Rules
- **Zero AI Dependency:** `src/lib/cost-engine/` imports only `src/data/models.ts`, `src/data/tiers.ts`, and `src/lib/schemas/workload.ts`.
- **Server-Verified Prices:** Frontend never passes dollar rates or savings numbers to `/api/reports`; the engine resolves all pricing strictly by `modelId` from `src/data/models.ts`.

### Sequential Lever Application Order (Preventing Double-Counting)
Each workload line passes through a strict **sequential waterfall** where each lever operates **only on the remaining post-previous-lever spend**:

1. **Step 0 — Baseline Monthly Spend ($B_0$):**
   - Computed from `requestsPerMonth × (avgInputTokens × inputRate + avgOutputTokens × outputRate) / 1_000_000` on the user's current model.
2. **Step 1 — Model Downgrade ($\Delta_{\text{downgrade}}$):**
   - Filters `src/data/tiers.ts` for models satisfying `(taskType, qualityRequirement)`.
   - Selects the cheapest eligible model `M_rec` (based on uncached token rates, or same model if current model is already cheapest/optimal).
   - Savings = `B_0 - Cost(M_rec)`. Remaining spend = `B_1 = Cost(M_rec)`.
   - *Why first:* Caching or batch discounts on an abandoned expensive model are phantom savings. Every subsequent optimization must be evaluated against `M_rec`'s actual rate card.
3. **Step 2 — Model Routing ($\Delta_{\text{routing}}$):**
   - Evaluated **after** downgrade: if `M_rec` is not already in the `'small'` tier for `taskType`, a conservative, explicitly documented share of "easy" requests (e.g., `40%`—exact split & rationale documented in `MODEL_TIERS.md` and UI) routes to the cheapest `'small'` model for that task type, while `60%` remains on `M_rec`.
   - Savings = `B_1 - B_2` (zero if `M_rec` is already the cheapest small model, preventing overlap with downgrade).
4. **Step 3 — Prompt Caching ($\Delta_{\text{caching}}$):**
   - Applied **only** to `repeatedPrefixShare` of input tokens on the traffic remaining on each post-routing model, using that model's real `cacheReadUsd` and amortized `cacheWriteUsd` (zero if `cacheReadUsd === null`).
   - Remaining spend = `B_3`.
5. **Step 4 — Batch Pricing ($\Delta_{\text{batch}}$):**
   - Applied **only** to `batchEligibleShare` of requests on the post-caching spend `B_3`, honoring `batchAppliesToCachedTokens` per provider so batch discounts are never stacked illegally on already-discounted cached tokens when a provider forbids it.
   - Remaining spend = `B_4`.
6. **Step 5 — Meterline Committed Capacity ($\Delta_{\text{meterline}}$):**
   - Applies Meterline's flat **20% discount off list price** (clearly labeled as Meterline's committed-use layer on top of architectural optimizations, never counted twice inside provider discounts).
   - Final Optimised Monthly Spend = `B_5`; Annual Savings = `(B_0 - B_5) × 12`.

This guarantees mathematically that:
$$\Delta_{\text{downgrade}} + \Delta_{\text{routing}} + \Delta_{\text{caching}} + \Delta_{\text{batch}} + \Delta_{\text{meterline}} = B_0 - B_5$$
with zero overlap.

---

## 10. Security Architecture

| Threat Vector | Control Mechanism | Assignment Requirement Satisfied |
|---|---|---|
| **LLM Key Drain (> $5/day)** | Atomic `reserve_llm_budget` Postgres RPC enforcing `<= $5.00/day` hard ceiling; cheap structured-output model; `max_tokens <= 800`; `description <= 1,500 chars`; fail-closed if DB unreachable. | Cost safety `<= $5/day` & documented cap behavior |
| **Endpoint Spam / Abuse** | `RateLimitService` per-IP limits on both `/api/intake` (`10/15m`) and `/api/leads` (`5/15m`). | Abuse protection on both LLM and lead endpoints |
| **Client-Side Price Tampering** | `/api/reports` accepts only workload dimensions & IDs; recalculates all prices/savings server-side from `src/data/models.ts`. | Calculations must not depend on frontend-supplied prices |
| **Secret Leakage** | Zero `NEXT_PUBLIC_` prefixes on LLM, Supabase Service Role, or Resend keys; `src/lib/schemas/env.ts` validates server-only env vars at runtime. | No secrets in repo or client bundle |
| **Public PII Exposure** | `reports` table contains zero PII columns; `leads` table is never queried on `/r/[id]` or `/api/og/[id]`; RLS blocks anonymous direct Supabase access. | Email & company stripped from public shareable URL |
| **LLM Prompt Injection / Bad JSON** | System prompt treats user text purely as untrusted data; output validated strictly via Zod enum/numeric bounds before returning to UI. | Schema validation & graceful fallback |

---

## 11. Test Architecture

Designed to satisfy and exceed the **minimum 8 automated tests** requirement using **Vitest**, **React Testing Library**, and **Playwright**, executed in **GitHub Actions**:

1. **Unit Tests — Cost Engine (`tests/unit/cost-engine.test.ts`, Vitest, ≥ 5 tests):**
   - Test 1: Baseline monthly & annual calculation accuracy across multiple providers/lines.
   - Test 2: Model downgrade selection respects `qualityRequirement` (`must_stay_frontier` blocks mid/small models; `cheapest_that_works` picks cheapest valid model).
   - Test 3: Prompt caching & batch pricing apply provider-specific rates (and return `$0` when unsupported).
   - Test 4: **Non-double-counting proof** — verifies that when a model is downgraded, caching and batch savings are calculated on the *recommended* model's rates (not the expensive baseline model), and sum of lever deltas equals `baseline - optimised`.
   - Test 5: Threshold classification (`> $1,000/mo` flags Meterline CTA; `< $50/mo` or optimal workload flags honest low-savings state) and Meterline 20% discount math.
2. **Unit Tests — AI Intake Validation & Guardrails (`tests/unit/intake-schema.test.ts`, Vitest, ≥ 2 tests):**
   - Test 6: Valid structured LLM JSON parses cleanly and preserves `inferredFields` annotations.
   - Test 7: Malformed JSON, negative token counts, invalid model IDs, or out-of-bounds shares (`> 1.0`) are rejected by Zod and trigger the manual-form fallback path.
3. **Unit Test — PII Isolation (`tests/unit/report-sanitization.test.ts`, Vitest):**
   - Test 8: Asserts `PublicReportDTO` serializer strips/excludes any `email` or `companyName` keys and never returns PII.
4. **Component Tests (`tests/components/*.test.tsx`, Vitest + React Testing Library):**
   - Workload multi-line add/remove/edit and `localStorage` persistence restoration.
   - AI review step displaying `"Inferred"` badges before cost calculation.
   - Results threshold CTAs (`> $1,000/mo` vs `< $50/mo`).
5. **E2E Smoke Tests (`tests/e2e/calculator.spec.ts`, Playwright):**
   - End-to-end manual workload → results → shareable `/r/[id]` navigation verifying zero login gate and PII omission.
6. **CI Pipeline (`.github/workflows/ci.yml`):**
   - Triggered on every push to `main` and PRs: `npm ci` → `npm run lint` → `npm run typecheck` → `npm run test` (Vitest + RTL) → `npm run build`.

---

## 12. Deployment & Environment Variables

### Deployment Architecture
- **Hosting:** **Vercel** connected to the public GitHub repo (`main` branch auto-deploys to production; PRs get preview deployments).
- **Database:** **Supabase** hosted PostgreSQL with schema migrations stored in `supabase/migrations/`.
- **Email:** **Resend** verified sending domain (or Resend onboarding sandbox during dev, verified domain for live production emails).
- **Lighthouse Optimization Plan:** Use `next/font` for zero-CLS typography, server-render `/r/[id]` and landing shell, render lever charts with pure lightweight SVG/Tailwind (avoiding heavy charting bundles) to maintain Mobile Lighthouse Performance ≥ 85, Accessibility ≥ 90, Best Practices ≥ 90.

### Environment Variables List

| Variable | Scope | Required | Purpose |
|---|---|---|---|
| `LLM_API_KEY` | **Server-only** | Yes | API key for plain-English intake model (never prefixed `NEXT_PUBLIC_`). |
| `LLM_MODEL` | **Server-only** | Yes | Cheap, fast structured-output model identifier for intake parsing. |
| `LLM_DAILY_SPEND_CAP_USD` | **Server-only** | Yes | Hard daily cap default `5.00` enforced by `SpendGuardService`. |
| `SUPABASE_URL` | **Server-only** | Yes | Supabase project URL for server DB client. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** | Yes | Privileged server key for RLS-protected `reports`, `leads`, `rate_limits`, `llm_daily_spend`. |
| `RESEND_API_KEY` | **Server-only** | Yes | Resend API key for transactional report emails. |
| `RESEND_FROM_EMAIL` | **Server-only** | Yes | Verified sender address (e.g., `reports@tokenwise.dev`). |
| `NEXT_PUBLIC_APP_URL` | Public (safe) | Yes | Canonical base URL for shareable report links and OG metadata (`https://...vercel.app`). |
| `IP_HASH_SALT` | **Server-only** | Yes | Secret salt for hashing visitor IPs in `rate_limits` without storing raw IPs. |

*(CI builds use safe dummy/placeholder env defaults only during `next build` if static analysis touches config, and never commit `.env.local`.)*

---

## 13. Five Important Technical Trade-Offs

1. **Next.js App Router Monolith vs. Separate Frontend + Python/FastAPI Backend**
   - *Decision:* Single Next.js App Router TypeScript codebase deployed on Vercel.
   - *Trade-off:* Gives up Python ecosystem libraries, but eliminates cross-origin config, duplicate schema definitions, and two-service deployment ops—allowing one Zod schema to govern UI forms, API routes, LLM output, and cost engine within a 6-day deadline.
2. **Static Versioned Pricing File (`src/data/models.ts`) vs. Dynamic Pricing Scraper / Admin DB**
   - *Decision:* Pricing lives in a version-controlled, TypeScript-typed catalogue synced 1:1 with `PRICING_SOURCES.md`.
   - *Trade-off:* Price updates require a code commit/deploy instead of an admin UI, but guarantees every rate is deterministic, peer-reviewed, type-checked, tested in CI, and traceable to an official source URL—a core assignment requirement.
3. **Supabase Atomic Postgres Counters vs. Dedicated Redis (Upstash) for Rate Limits & $5/Day Cap**
   - *Decision:* Use atomic Postgres RPCs in Supabase (`rate_limits` and `llm_daily_spend`) instead of adding Upstash Redis.
   - *Trade-off:* Slightly higher latency (~20–40ms) per `/api/intake` or `/api/leads` call compared to edge Redis, but avoids introducing another external vendor, credential, and failure point while still preventing concurrent serverless race conditions.
4. **Server-Authoritative Report Persistence (`POST /api/reports`) vs. URL Query-Param Encoding for Sharing**
   - *Decision:* Persist PII-free workload & calculated snapshots in Supabase `reports` under a short ID (`/r/[id]`).
   - *Trade-off:* Requires database storage for shared links instead of stateless base64 URLs, but prevents ugly/truncated 2,000-character URLs on X/LinkedIn, keeps `/api/og/[id]` fast and clean, and guarantees shared links reflect server-verified pricing rather than client-tampered query params.
5. **Lightweight Custom SVG/Tailwind Lever Chart vs. Heavy Charting Library (e.g., Chart.js / Highcharts)**
   - *Decision:* Render the lever contribution waterfall/bar chart with accessible semantic HTML + inline SVG/Tailwind.
   - *Trade-off:* Less out-of-the-box animation than full charting suites, but removes 60–150KB of client JavaScript—directly protecting Mobile Lighthouse Performance ≥ 85 and Accessibility ≥ 90 while ensuring crisp screenshots.
