# TokenWise — LLM Cost Optimizer

TokenWise is a Meterline take-home MVP for understanding recurring LLM API spend. Users can enter workload rows manually or draft them from a natural-language description, review the inputs, and receive a server-calculated estimate of current and optimized spend. The objective is to make cost-reduction opportunities understandable without letting AI generate prices or savings.

The application uses a verified, intentionally partial pricing catalogue. Estimates are not quotes, measured outcomes, or guarantees.

## MVP capabilities

- Multi-row workload entry with provider-dependent model choices, Zod validation, and browser `localStorage` restore/save.
- Optional OpenAI Structured Outputs intake. Extracted, inferred, and missing values remain reviewable; manual entry remains available if intake fails.
- Server-authoritative report calculation using the deterministic TypeScript cost engine.
- Results dashboard with per-workload costs, savings by optimization stage, assumptions, and conditional savings messaging.
- Private report persistence in Supabase, UUID-based public report pages, sanitized public summaries, canonical metadata, and dynamic Open Graph images.
- Optional lead capture, private Supabase persistence, trusted-proxy-IP rate limiting, and one-time Resend confirmation email.

## Technology

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4.
- Zod 4 for workload and API validation.
- Vitest 2 for unit, route, server-rendered UI, and mocked end-to-end journey tests.
- Supabase PostgreSQL through server-only PostgREST requests and SQL RPCs; no Supabase client SDK.
- OpenAI Responses API and Resend are called with native `fetch`; no provider SDKs are installed.

## Prerequisites

- Node.js **20.9 or newer** (the installed Next.js package engine requirement).
- npm.
- A Supabase project for saved reports and safety RPCs.
- OpenAI credentials only if AI intake is to be enabled.
- Resend credentials and a verified sender domain only if confirmation email is to be enabled.

## Local setup

```bash
npm ci
```

Copy the example environment file to `.env.local` (PowerShell: `Copy-Item .env.example .env.local`; macOS/Linux: `cp .env.example .env.local`) and set the values described below. Never commit `.env.local`, and never prefix server secrets with `NEXT_PUBLIC_`.

```bash
npm.cmd run dev
```

Open `http://localhost:3000`. The health endpoint is `GET /api/health`.

## Environment variables

The current code reads the following variables; `.env.example` is the template. Blank optional provider values intentionally disable those integrations.

| Variable | Required for | Notes |
| --- | --- | --- |
| `SUPABASE_URL` | Report persistence, AI safety, lead capture | Supabase project URL; server-only. |
| `SUPABASE_SECRET_KEY` | Same server operations | Preferred modern server-only Supabase key. Never expose it to browser code. The legacy `SUPABASE_SERVICE_ROLE_KEY` variable is also accepted. |
| `TOKENWISE_INTAKE_IP_HASH_SECRET` | Intake and lead rate limits | HMAC secret with at least 32 characters. Raw client IPs are not stored. |
| `OPENAI_API_KEY` | Natural-language AI intake | Optional; without it, intake returns a safe unavailable response and manual entry remains usable. |
| `RESEND_API_KEY` | Confirmation email | Optional; lead persistence can succeed while email acceptance is false. |
| `RESEND_FROM_EMAIL` | Confirmation email | Bare email address on a domain verified in Resend. |
| `NEXT_PUBLIC_APP_URL` | Canonical/share links and email report URL | Public site origin, e.g. `https://your-domain.example`; do not include credentials. |

The intake model (`gpt-4.1-mini`), input/output pricing, and 800-token output limit are centralized in `src/server/intake/config.ts`. The `$5 USD` daily intake cap is enforced by the SQL reservation/reconciliation implementation, not an environment variable. The `LLM_API_KEY`, `LLM_MODEL`, and `LLM_DAILY_SPEND_CAP_USD` names used by older drafts are not read by the current code.

## Supabase migrations

For a fresh database, apply the SQL files in timestamp order using the Supabase SQL Editor or your established migration workflow:

1. `supabase/migrations/20261216000000_intake_safety.sql` — intake spend ledger, hashed-IP rate limits, reservations, and atomic RPCs.
2. `supabase/migrations/20261216000001_tokenwise_reports.sql` — private report snapshots.
3. `supabase/migrations/20261216000002_tokenwise_leads.sql` — private leads and lead rate-limit RPC.

Do not grant anonymous or authenticated access to the private tables. The SQL enables RLS and restricts table/RPC privileges; application reads and writes use the server-only service-role transport. On an existing project, check its migration history and apply only missing migrations in order.

Migration state is not tracked in this repository. The report migration was previously **reported by the operator as applied**, but was not checked against the live database here. The lead migration was **not applied** during implementation and must be applied before the lead endpoint can work. The intake migration’s live state was not verified as part of this documentation pass.

## Commands

```bash
npm.cmd run dev       # development server
npm.cmd test          # Vitest suite
npm.cmd run lint      # ESLint
npm.cmd run typecheck # tsc --noEmit
npm.cmd run build     # production build
npm.cmd run start     # serve a completed production build
```

## Deployment

1. Create/configure the Supabase project and apply any missing migrations in order.
2. Deploy this Next.js repository to a compatible Next.js host (the app uses App Router server routes and `next/og`; Vercel is the expected deployment target).
3. Configure the server-only environment variables in the hosting project. Set `NEXT_PUBLIC_APP_URL` to the canonical production origin.
4. Configure `RESEND_FROM_EMAIL` on a domain verified in Resend. Keep provider usage within the available plan and do not enable paid overages under a zero-budget deployment.
5. Run the production build before release and verify health, report creation, public sharing, and lead behavior in a non-production/test environment with mocked or otherwise controlled external calls.

No deployment URL, production database check, or Lighthouse result is recorded in this repository; deployment is not claimed as complete.

## Known limitations

- The verified cost catalogue is partial. Models without verified price and task-tier data are excluded from authoritative recommendations; model options visible in the form are not all calculable.
- Routing uses an assumed 40% easy-traffic share, not measured classification. Frontier requirements disable routing; a small primary disables it as well.
- Cache-write volume is not part of the nine-field workload form. Caching that requires an unknown write volume is therefore disabled; the engine only uses supported, verified metadata.
- Gemini 3.8 Flash promotional pricing is removed from authoritative calculations starting 2027-01-01; no replacement price is inferred.
- Public report UUID links are bearer links: anyone possessing one can view the sanitized summary. Authentication, expiry, and revocation are not implemented.
- Resend acceptance is not proof of inbox delivery. If email configuration/provider acceptance is unavailable, the lead remains saved and the response reports `emailAccepted: false`.
- AI intake is optional but may incur OpenAI charges when enabled. The `$5/day` cap is an upper safety limit, not a promise of free usage. Automated tests make no live OpenAI, Supabase, or Resend calls.
- Tests use Vitest in Node with server-rendered markup and mocks. No Playwright/browser automation, real clipboard interaction, or live integration suite is installed.

## Project documentation

- [Architecture](./ARCHITECTURE.md) · [API reference](./API.md) · [Test inventory](./TESTS.md)
- [AI intake prompt and decisions](./PROMPTS.md) · [Initial architecture blueprint (historical)](./ARCHITECTURE_PLAN.md)
- [Pricing sources](./PRICING_SOURCES.md) · [Model tiers](./MODEL_TIERS.md) · [Build log](./BUILD_LOG.md)
