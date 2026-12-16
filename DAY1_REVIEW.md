# DAY1_REVIEW.md — Independent Senior Engineering Review

**Review Date:** 2026-12-16 (Day 1)  
**Reviewer Role:** Independent Senior Engineering Reviewer  
**Scope Inspected:** Original Round 1 assignment brief, [DAY1_REQUIREMENTS.md](./DAY1_REQUIREMENTS.md), [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md), [README.md](./README.md), all 14 required root deliverables/templates, [research/model-catalogue.csv](./research/model-catalogue.csv), [research/benchmark-research.md](./research/benchmark-research.md), [package.json](./package.json), [tsconfig.json](./tsconfig.json), [next.config.ts](./next.config.ts), [.gitignore](./.gitignore), [.env.example](./.env.example), and all files under `src/`.

---

## 1. Executive Summary & Check-by-Check Audit

| # | Review Question | Status | Summary |
|---|---|---|---|
| 1 | Approved technology stack? | **Pass (Base)** | Next.js `16.5.2` (App Router), React `19.3.1`, TypeScript `^5`, Tailwind CSS `4.3.3`, ESLint `^10` installed. Planned libs (`zod`, `@supabase/supabase-js`, `resend`, `shadcn/ui`, `vitest`, `@testing-library/react`, `playwright`) deferred appropriately until Day 2+. See Next.js 16 config warning below. |
| 2 | Folder structure supports planned architecture? | **Needs Alignment** | Structural mismatch between `ARCHITECTURE_PLAN.md` (`src/server/*`, `src/components/intake|results`) and `README.md` / actual directories (`src/services/`, `src/features/`, `src/lib/intake/`, `src/server/db/`). |
| 3 | Frontend and server responsibilities separated? | **Pass (Planned)** | Current code has `src/app/page.tsx` + `src/components/SiteHeader.tsx` and `src/app/api/health/route.ts`. Server-only enforcement (`server-only` package / lint rules) not yet added. |
| 4 | Cost engine planned as independent deterministic logic? | **Needs Clarification** | Planned cleanly in `src/lib/cost-engine/` with zero AI/network calls, but Meterline 20% discount base vs. post-batch spend (`B_4`) needs exact reconciliation with the brief. |
| 5 | AI intake separated from calculations? | **Pass** | `/api/intake` returns editable draft lines with `inferredFields` for user review before deterministic calculation runs. |
| 6 | API keys protected? | **Pass** | Zero API keys or secrets anywhere in repository or `src/` code. |
| 7 | `.env.local` excluded from Git? | **Pass** | `.gitignore` excludes `.env*` while explicitly opting in `!.env.example`. |
| 8 | `.env.example` names only, no secrets? | **Pass** | Contains variable names only (empty values). Only `NEXT_PUBLIC_APP_URL` uses `NEXT_PUBLIC_`. |
| 9 | Unnecessary dependencies installed? | **Pass** | Only minimal Next.js + React + Tailwind + TypeScript + ESLint packages installed. |
| 10 | Assignment requirements missing from `DAY1_REQUIREMENTS.md`? | **Minor Gap** | Core 6 MVP features, constraints, tests, and deliverables are captured; minor gaps around mid-tier `$50–$1,000/mo` UX and DeepSeek 2-vs-3 model reconciliation. |
| 11 | Exact required documentation filenames present? | **Pass** | All 13 root Markdown files + `.github/workflows/ci.yml` exist with exact required filenames. |
| 12 | Research files structured correctly? | **Needs Day 2 Verification** | 22 models across 6 provider categories exist in `research/model-catalogue.csv`, but several rates and `MODEL_TIERS.md` task placements remain unverified / `Requires Human Review`. |
| 13 | Undocumented assumptions? | **Gaps Found** | Caching TTL/write-amortization rule, routing split %, DeepSeek Peak/Off-Peak blend, token-cliff (>100K/>272K) behavior, `/api/intake` model choice, and `$50–$1,000/mo` CTA are still open. |
| 14 | Contradictions between architecture and assignment? | **2 Found** | (1) Meterline "20% off list price" vs. applying 20% on post-batch spend `B_4`; (2) Next.js `cacheComponents: true` impact on dynamic `/r/[id]` SSR; plus folder-naming drift and uncommitted Day 1 docs. |

---

## 2. Detailed Findings & Recommended Corrections

### Finding 1 — Folder Structure Drift Between `ARCHITECTURE_PLAN.md` and `README.md` / `src/`
- **Severity:** High
- **Affected Files:** `ARCHITECTURE_PLAN.md`, `README.md`, `src/services/`, `src/features/`, `src/lib/intake/`, `src/server/db/`
- **Why it matters:** `ARCHITECTURE_PLAN.md` defines backend services in `src/server/{intake,reports,leads,email,security}` and UI in `src/components/{intake,results}`, whereas `README.md` and the filesystem introduce `src/services/`, `src/features/`, `src/lib/intake/`, and `src/server/db/`. Starting Day 2 with overlapping directories increases the risk of putting server-only DB/LLM code inside `src/lib/` or `src/services/` where client components could accidentally import it.
- **Recommended correction:** Standardize on one convention before writing feature code—keep `src/server/` strictly for server-only code (`db/`, `intake/`, `reports/`, `leads/`, `email/`, `security/`), `src/lib/` strictly for pure isomorphic TypeScript (`cost-engine/`, `schemas/`, `utils.ts`), `src/data/` for static pricing/tiers, and `src/components/` (or `src/features/`) for UI. Remove unused placeholder directories and update `ARCHITECTURE_PLAN.md` and `README.md` to match.

### Finding 2 — Meterline 20% Discount Formula Tension ("Off List Price" vs. Post-Batch Spend)
- **Severity:** High
- **Affected Files:** `ARCHITECTURE_PLAN.md` (Section 9, Step 5), `DAY1_REQUIREMENTS.md` (Section 7 & Section 18)
- **Why it matters:** The assignment states *"assume a flat 20% off list price and say so"*, while `ARCHITECTURE_PLAN.md` applies Meterline's 20% discount sequentially on top of `B_4` (post-downgrade, post-routing, post-caching, post-batch spend). If a model uses Batch API (50% off list) or cached input (90–95% off list), applying an extra 20% on `B_4` implies stacking committed-use discounts on top of provider batch/cache discounts, which may look like double-counting or unrealistic pricing to a reviewer who manages an LLM budget.
- **Recommended correction:** Explicitly lock and document the mathematical rule before writing `src/lib/cost-engine/`: either (a) Meterline committed-use applies 20% off the synchronous list rate of the recommended/routed model(s) (not stacked on provider batch discounts, or only on unbatched/uncached portions), OR (b) clearly model and justify why Meterline's 20% committed capacity discount applies to the post-architecture bill `B_4` (and verify it in the non-double-counting unit test).

### Finding 3 — Unverified Pricing Entries & DeepSeek 2-Model vs. 3-Tier Gap
- **Severity:** High
- **Affected Files:** `PRICING_SOURCES.md`, `MODEL_TIERS.md`, `research/model-catalogue.csv`
- **Why it matters:** The assignment requires flagging/supporting flagship, mid-tier, and smallest models across ≥ 6 providers and warns *"Pricing and benchmark accuracy matters. Every number must cite a source. We spot-check."* Currently:
  - **Groq (Hosted Open-Weight):** `meta-llama/llama-4-maverick-17b-128e-instruct` and `meta-llama/llama-4-scout-17b-16e-instruct` lack verified official `groq.com` / `together.ai` prices (`UNVERIFIED`), and `openai/gpt-oss-120b`/`20b` have conflicting console vs. developer rates and missing context windows.
  - **DeepSeek:** Officially offers only 2 active models (`deepseek-v4-pro` and `deepseek-flash`) after retiring `deepseek-chat`/`deepseek-reasoner`, leaving the 3rd (smallest) tier slot empty unless `deepseek-flash` is documented as serving both mid-tier and smallest or an open-weight hosted DeepSeek distill model is included under hosted open-weight.
  - **OpenAI / Anthropic / Gemini / Mistral:** Specific sub-fields (Luna 30m cache write, Astra >272K output, Fable 5.2 cache, Gemini 4 explicit cache, Mistral Large 4 `$0.70` vs `$1.36`, Small 4 output/caching) are tagged `TODO`.
  - **Gemini 3.8 Flash Promo Cliff:** Promotional `$0.75/$3.75` ends `2026-12-31` (16 days away), rising to `$1.50/$7.50` on `2027-01-01`.
- **Recommended correction:** Before coding `src/data/models.ts` on Day 2, manually open each official provider pricing page in a browser to resolve every `TODO` item in `PRICING_SOURCES.md` (especially Groq or Together AI open-weight Llama rates), decide whether `gemini-4-hydrogen` replaces `gemini-3.8-flash` as Gemini's primary mid-tier, and document the DeepSeek 2-model reality explicitly.

### Finding 4 — Unresolved Tier Placements (`Requires Human Review`) in `MODEL_TIERS.md`
- **Severity:** High
- **Affected Files:** `MODEL_TIERS.md`, `research/benchmark-research.md`
- **Why it matters:** The cost engine's Model Downgrade lever deterministically selects the cheapest model satisfying `(taskType, qualityRequirement)`. Right now, many cells across Summarisation, Classification/Extraction, RAG/Q&A, and Hosted Open-Weight models are marked `Requires Human Review`. If left unresolved, `src/data/tiers.ts` cannot be encoded deterministically without silent guesswork.
- **Recommended correction:** Before implementing `src/data/tiers.ts`, look up direct benchmark scores (LMArena, Artificial Analysis, LiveBench, BFCL, SWE-bench, Vectara HHEM/RULER) for the remaining models and convert every `Requires Human Review` cell into a cited `frontier` / `mid` / `small` tier with an explicit judgment note.

### Finding 5 — Undocumented Cost-Engine Edge Assumptions (Caching TTL, Peak/Off-Peak, Token Cliffs)
- **Severity:** Medium
- **Affected Files:** `ARCHITECTURE_PLAN.md`, `DAY1_REQUIREMENTS.md`
- **Why it matters:** Real provider rate cards uncovered during Day 1 research contain non-trivial billing mechanics that are not yet specified in the cost engine design:
  1. **Prompt Caching Write Amortization:** Without an assumed cache hit rate / write-to-read ratio (or minimum request volume threshold), caching could appear profitable on workloads whose requests are too infrequent for a 5m/30m/1h cache TTL.
  2. **DeepSeek Peak vs. Off-Peak Pricing:** DeepSeek charges 2× during Peak UTC hours (`01:00–04:00` & `06:00–10:00` Mon–Fri). Engine must specify whether it uses Off-Peak, Peak, or a 24/7 time-weighted blend.
  3. **Prompt-Length Cliffs:** `claude-haiku-5-5` jumps **5×** above 100K input tokens, and GPT-6 models jump **2×** input above 272K tokens. Ignoring these cliffs would distort recommendations on long-context RAG workloads.
  4. **Routing Split Ratio:** Default split between small and primary models (`40/60` vs `70/30` vs task-based) is still undecided.
- **Recommended correction:** Document these four deterministic rules in `BUILD_LOG.md` and `ARCHITECTURE_PLAN.md` before coding `src/lib/cost-engine/`.

### Finding 6 — Next.js 16 `cacheComponents: true` & `partialPrefetching: true` Risk for Dynamic Routes
- **Severity:** Medium
- **Affected Files:** `next.config.ts`
- **Why it matters:** `create-next-app` enabled `cacheComponents: true` and `partialPrefetching: true` in `next.config.ts`. In Next.js 16, `cacheComponents` enforces strict static-vs-dynamic boundaries (requiring `<Suspense>` around dynamic server data fetching like Supabase queries in `/r/[id]`, or `'use cache'` directives). Unprepared Server Components can fail `next build` on Day 3–4.
- **Recommended correction:** Keep `cacheComponents: true` only if intentionally wrapping dynamic DB reads in `<Suspense>`, or verify `/r/[id]` builds cleanly early when creating dynamic routes (and note the choice in `BUILD_LOG.md`).

### Finding 7 — CI Test Step Silently Skips Missing Tests (`--if-present`)
- **Severity:** Medium
- **Affected Files:** `.github/workflows/ci.yml`, `package.json`
- **Why it matters:** `.github/workflows/ci.yml` currently runs `npm run test --if-present` because Vitest is not installed yet. While appropriate for Day 1 initialization, if `--if-present` is not removed once tests are added, a broken or renamed test script could still produce green CI checks without running tests.
- **Recommended correction:** On Day 2 when installing Vitest and React Testing Library, add `"test": "vitest run"` to `package.json` and change `.github/workflows/ci.yml` to strictly run `npm run test`.

### Finding 8 — Uncommitted Day 1 Files & `BUILD_LOG.md` Placeholder Dates
- **Severity:** Medium
- **Affected Files:** `.git` working tree, `BUILD_LOG.md`
- **Why it matters:** `git log` currently has one commit (`cc1d26b chore: initialize TokenWise Next.js project`), while `README.md` is modified and 14+ files (`.github/`, `ARCHITECTURE.md`, `BUILD_LOG.md`, `PRICING_SOURCES.md`, `MODEL_TIERS.md`, `research/`, etc.) are untracked/uncommitted. Additionally, `BUILD_LOG.md` still uses `## Day 1 — YYYY-MM-DD` and `Hours worked: TODO`. Because the grading script checks distinct commit dates (`>= 5` days) and matches `BUILD_LOG.md` against `git log`, Day 1's actual date and work must be logged and committed on Day 1.
- **Recommended correction:** Fill in `Day 1 — 2026-12-16` in `BUILD_LOG.md` with honest hours and actual Day 1 deliverables, and commit all Day 1 work using Conventional Commits before midnight IST.

### Finding 9 — Unresolved Intake Model, Mid-Tier CTA, and Share URL Lifecycle
- **Severity:** Low / Product Decision
- **Affected Files:** `.env.example`, `ARCHITECTURE_PLAN.md`, `DAY1_REQUIREMENTS.md`
- **Why it matters:** `LLM_MODEL` is undecided (needed to compute conservative worst-case token reservations for the `$5/day` spend cap), the CTA for the `$50–$1,000/month` middle savings band is undecided, and whether `/r/[id]` is saved immediately on calculation or only when clicking Save/Share is undecided.
- **Recommended correction:** Lock these three product decisions at the start of Day 2 and record them in `BUILD_LOG.md`.

### Finding 10 — Unused Utility & Missing `server-only` Guardrail
- **Severity:** Low
- **Affected Files:** `src/lib/utils.ts`, `package.json`
- **Why it matters:** `src/lib/utils.ts` defines `joinClassNames` which is currently unused anywhere in `src/`, and `server-only` is not installed yet to statically prevent client components from importing server modules when Supabase/Resend/LLM code is added.
- **Recommended correction:** Install `server-only` alongside Day 2 backend dependencies and remove or replace `joinClassNames` once `shadcn/ui` (`clsx` + `tailwind-merge` `cn()`) is configured.

---

## 3. Build, Lint, and Typecheck Verification (Actual Results)

Executed on `2026-12-16` against the current repository state:

| Command | Exit Code | Observed Result |
|---|---|---|
| `npm run lint` (`eslint`) | `0` | Passed cleanly with zero warnings or errors. |
| `npm run typecheck` (`tsc --noEmit`) | `0` | Passed cleanly with strict TypeScript checking. |
| `npm run build` (`next build` Turbopack) | `0` | Succeeded (`Compiled successfully in 525ms`, `Finished TypeScript in 1057ms`, static routes `/`, `/_not-found`, `/api/health` generated). |
| `npm run test` | *Not Run* | **Not implemented yet** (Vitest and ≥ 8 required tests are scheduled for Days 2–5). |

---

## 4. Day 1 Readiness Assessment

**Assessment: READY FOR DAY 2 (WITH PRE-CODING ACTION ITEMS)**

### What Is Solid Today
- Clean Next.js `16.5.2` + TypeScript + Tailwind CSS + ESLint baseline compiling and passing `lint`, `typecheck`, and `build`.
- Secret hygiene and `.env.example` / `.gitignore` boundaries are cleanly established from Day 1.
- All 14 required assignment deliverable files exist at exact root paths with structural guardrails (`TODO` markers, zero fabricated quotes/metrics/tests).
- Initial multi-provider pricing and benchmark research uncovered critical real-world nuances early (OpenAI 272K cliff, Haiku 100K cliff, DeepSeek Peak/Off-Peak & retired aliases, Groq batch-vs-cache non-stacking).

### Mandatory Pre-Coding Checklist Before Starting Day 2 Implementation
1. **Commit Day 1 work & update `BUILD_LOG.md`** with `2026-12-16` entry so Git history starts cleanly on Day 1.
2. **Start outreach for 3 real customer interviews** (`CUSTOMER_CONVERSATIONS.md`) immediately — scheduling takes calendar days.
3. **Reconcile folder naming** between `ARCHITECTURE_PLAN.md` (`src/server/*`) and `src/services/` / `src/lib/intake/` so client/server boundaries stay unambiguous.
4. **Resolve `TODO` official prices & `Requires Human Review` tiers** in `PRICING_SOURCES.md` and `MODEL_TIERS.md`, and lock the 5 deterministic engine rules (lever order + Meterline 20% base, routing split, cache write amortization, DeepSeek peak blend, token-cliff handling).
5. **Install Day 2 core packages** (`zod`, `vitest`, `@testing-library/react`, `server-only`, etc.) and implement the deterministic cost engine + unit tests before building UI or AI intake.
