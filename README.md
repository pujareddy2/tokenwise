# TokenWise — LLM Cost Optimizer

TokenWise is a free, zero-login web application built for Meterline that analyzes LLM API workloads and computes deterministic monthly and annual savings across model downgrades, prompt caching, batch pricing, model routing, and committed capacity. It combines optional plain-English AI workload intake (with schema validation and manual fallback) with source-cited pricing and benchmark-backed model recommendations for engineers and founders.

> **Status:** Initial documentation and Next.js project shell created. Core application features, tests, live deployment, screenshots, and demo video are pending (`TODO`).

---

## Live Deployment

- **Deployed URL:** `TODO: Add live Vercel production URL once deployed`
- **Mobile Lighthouse Verification:** `TODO: Record Performance (>= 85), Accessibility (>= 90), and Best Practices (>= 90) scores from deployed URL`

---

## Screenshots & Demo Video

- **Demo Video:** `TODO: Add link to recorded walkthrough / demo video`
- **Screenshot 1 — Workload Intake (Plain-English & Manual Editor):** `TODO: Replace with real screenshot path/URL`
- **Screenshot 2 — Deterministic Cost Breakdown & Lever Chart:** `TODO: Replace with real screenshot path/URL`
- **Screenshot 3 — Shareable Public Report & OG Preview Card:** `TODO: Replace with real screenshot path/URL`

---

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Environment Variables

Copy `.env.example` to `.env.local` and configure required values (never commit `.env.local` or expose secrets with `NEXT_PUBLIC_`):

```bash
cp .env.example .env.local
```

| Variable | Scope | Purpose |
|---|---|---|
| `LLM_API_KEY` | Server-only | API key for plain-English intake endpoint |
| `LLM_MODEL` | Server-only | Model identifier for structured intake parsing |
| `LLM_DAILY_SPEND_CAP_USD` | Server-only | Hard daily spend ceiling (max `5.00`) |
| `SUPABASE_URL` | Server-only | Supabase PostgreSQL project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Server-side Supabase service key |
| `RESEND_API_KEY` | Server-only | Resend API key for transactional report emails |
| `RESEND_FROM_EMAIL` | Server-only | Verified sender address for report emails |
| `IP_HASH_SALT` | Server-only | Secret salt for rate-limit IP hashing |
| `NEXT_PUBLIC_APP_URL` | Public | Base URL for shareable links and Open Graph tags |

### 3. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Health endpoint: `GET /api/health`.

### 4. Lint, Type-Check, and Production Build

```bash
npm run lint
npm run typecheck
npm run build
npm run start
```

### 5. Deploy

`TODO: Document exact Vercel deployment steps and production environment configuration once deployed.`

---

## Decisions (5 Key Trade-Offs)

1. **Trade-off 1 — Monolithic Next.js App Router vs. Separate Backend Service:** `TODO: Document final decision rationale and trade-off observed during build.`
2. **Trade-off 2 — Version-Controlled Pricing Catalogue vs. Dynamic Database/Scraper:** `TODO: Document final decision rationale and trade-off observed during build.`
3. **Trade-off 3 — Supabase Atomic Postgres Counters vs. Dedicated Redis for Rate Limiting & $5/Day Cap:** `TODO: Document final decision rationale and trade-off observed during build.`
4. **Trade-off 4 — Server-Persisted Shareable Reports (`/r/[id]`) vs. Stateless URL Query Encoding:** `TODO: Document final decision rationale and trade-off observed during build.`
5. **Trade-off 5 — Lightweight Custom SVG/CSS Charts vs. Heavy Client Charting Libraries (Lighthouse Performance):** `TODO: Document final decision rationale and trade-off observed during build.`

---

## Supporting Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) · [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md)
- [BUILD_LOG.md](./BUILD_LOG.md) · [RETRO.md](./RETRO.md) · [TESTS.md](./TESTS.md)
- [PRICING_SOURCES.md](./PRICING_SOURCES.md) · [MODEL_TIERS.md](./MODEL_TIERS.md) · [PROMPTS.md](./PROMPTS.md)
- [GTM.md](./GTM.md) · [UNIT_ECONOMICS.md](./UNIT_ECONOMICS.md) · [CUSTOMER_CONVERSATIONS.md](./CUSTOMER_CONVERSATIONS.md) · [LANDING_COPY.md](./LANDING_COPY.md) · [METRICS.md](./METRICS.md)
