# BUILD_LOG.md — 6-Day Engineering Build Log

> **Format Rules:** Keep one entry per day for all 6 days using the exact headings and fields below. Compare daily entries with actual `git log` commits. If a day is taken off, record `Hours worked: 0` and a one-line reason. Never pad or fabricate entries.

## Day 1 — 2026-12-16
**Hours worked:** 1
**Shipped today:** Extracted all assignment requirements into `DAY1_REQUIREMENTS.md`, designed the system blueprint in `ARCHITECTURE_PLAN.md`, initialized the `tokenwise` Next.js 16 + TypeScript + Tailwind + ESLint repository, ran initial official pricing and benchmark research across 6 providers (`research/model-catalogue.csv`, `research/benchmark-research.md`, `PRICING_SOURCES.md`, `MODEL_TIERS.md`), created the 14 root deliverable templates and `.github/workflows/ci.yml`, and completed an independent engineering review (`DAY1_REVIEW.md`).
**Learned:** Real 2026 provider rate cards contain important non-linear pricing mechanics that must be modeled explicitly: OpenAI's 272K input token cliff, Anthropic Haiku 5.5's 100K prompt-length 5× jump, DeepSeek's retirement of `deepseek-chat`/`deepseek-reasoner` in favor of `deepseek-v4-pro`/`deepseek-flash` with Peak/Off-Peak pricing and no separate Batch API, and Groq's rule that Batch API 50% discounts do not stack with prompt caching. Also caught Next.js 16's `cacheComponents: true` default and a duplicated `origin` remote URL early.
**Stuck on:** Several open-weight hosted rates (Groq Llama 4 Maverick/Scout), Mistral Small 4/Ministral 3B caching/batch flags, Gemini explicit cache storage fees, and task-specific benchmark placements (`Requires Human Review` in `MODEL_TIERS.md`) need resolution before locking deterministic tier rules. Three real customer discovery interviews (`CUSTOMER_CONVERSATIONS.md`) also still need to be scheduled.
**Tomorrow:** Reconcile `src/` directory layout, resolve cost-engine lever ordering and Meterline 20% discount base rules, install Zod + Vitest + React Testing Library, implement the deterministic cost engine with ≥5 unit tests (including non-double-counting proof), and begin customer discovery outreach.

## Day 2 — 2026-12-16
**Hours worked:** 1
**Shipped today:** Implemented the responsive multi-row workload form with all nine assignment fields, Add/Edit/Remove row behavior, six provider options, provider-dependent catalogue model options, exact task types and quality requirements, Zod validation, field-level errors, validated localStorage restoration, and safe localStorage persistence. Integrated the form into the TokenWise homepage and verified the provider/model dependency, multiple rows, persistence after refresh, and eligible-request validation in the browser.
**Learned:** Keeping the workload schema and provider/model catalogue in one domain module makes the form validation and dependent selections share the same source of truth. Browser-only storage access must be delayed until after hydration, and storage writes must tolerate quota or security failures so persistence cannot break the form.
**Stuck on:** The deterministic cost engine, AI intake, results page, and backend features remain for later build days; no pricing or optimisation behavior was added to this Day 2 slice.
**Tomorrow:** Implement the deterministic cost-engine foundation and its initial tests using the researched catalogue and documented non-double-counting rules.

## Day 3 — 2026-12-16
**Hours worked:** 1
**Shipped today:** Implemented the deterministic six-stage cost engine for baseline cost, quality-constrained downgrade, routing, prompt caching, batch pricing, and the Meterline 20% discount; added workload-level cache-write allocation, validation for numeric inputs and provider metadata, savings reconciliation, routing quality guards, and a 13-test Vitest suite covering cost calculations, routing, caching, batch stacking, Meterline, invalid input, missing pricing, and rounding reconciliation. Ran tests, lint, typecheck, and production build successfully.
**Learned:** Downgrade must select the cheapest verified model allowed by the task-specific quality requirement, while routing remains a separate 40/60 traffic assumption with explicit frontier and small-primary exclusions. Reconciliation must use unrounded internal totals before rounding displayed aggregates to avoid false failures across small workloads.
**Stuck on:** The engine still depends on verified provider pricing, cache, batch, and task-tier metadata; unsupported or unverified model capabilities are excluded from authoritative optimization calculations.
**Tomorrow:** Integrate the verified cost-engine outputs into the results experience without changing the deterministic calculation policy.

## Day 4 — 2026-12-16
**Hours worked:** Not recorded
**Shipped today:** Centralized the server-only GPT-4.1-mini model and pricing configuration, reserved for the complete serialized intake request, enforced the 800 output-token limit, and connected Supabase-backed IP rate limiting and atomic daily spend protection to the AI intake API. Added strict Structured Outputs and Zod validation, then integrated AI intake into the existing workload form with editable extracted fields, visible missing/inferred values, and manual-entry fallback. Added mocked API, route, form, and safety regression coverage; the verification suite contains 48 passing tests.
**Learned:** Intake safety must be enforced before every provider request and reconciled against actual usage afterward. Complete-request reservation bounds and explicit field provenance prevent incomplete or inferred AI output from being mistaken for user-provided workload data.
**Stuck on:** OpenAI and Supabase interactions were mocked during verification; no live integration test was run. The workload form currently saves locally and is not yet connected to the deterministic cost engine, so cost results are not produced from form submission.
**Tomorrow:** Connect the verified workload data to the results experience and deterministic cost-engine outputs without changing the established calculation policy.

## Day 5 — Date unknown

> **Development date:** Unknown. These Day 5 files are uncommitted in the inspected working tree, so Git does not establish when each milestone was implemented. The repository history establishes Day 1–Day 4 commits on 2026-12-16, not the dates or hours for this work.
> **Hours worked:** Not recorded.
**Shipped today:** Six documented milestones: cost-engine integration, results dashboard, server-authoritative reports, public sharing, lead capture/email, and regression coverage.

### Entry 1 — Workload calculation and catalogue integration
**Development date:** Unknown (see Day 5 date note above).
**Work completed:** Connected the validated workload submission to the existing server-side deterministic cost engine.
**Technical implementation:** `POST /api/reports` accepts workload input, enforces a 64 KiB body bound, validates `CreateReportRequestSchema`, and calculates using `calculateCostEngine()` with `getActivePricingCatalogue()` and `VERIFIED_QUALITY_TIERS`. The browser does not submit authoritative financial results. Active catalogue selection excludes the expired Gemini promotional record from 2027-01-01; no replacement price is inferred.
**Verification/results:** Cost-engine, catalogue, workload-form, and report-route coverage is included in the latest recorded 103-test Vitest run. The report handler calculates on the server; AI intake remains extraction-only.

### Entry 2 — Results dashboard
**Development date:** Unknown (see Day 5 date note above).
**Work completed:** Added the results experience using the persisted report response.
**Technical implementation:** `ResultsDashboard` displays the returned `CostEngineResult`, workload/stage breakdowns, savings summary, assumptions, and threshold messaging. A reducer tracks idle/loading/error/success; editing workloads invalidates the prior result and report ID. The UI does not recalculate cost values.
**Verification/results:** Results-dashboard tests cover engine-derived totals, threshold behavior, and UI states; they are included in the 103-test suite.

### Entry 3 — Server-authoritative report persistence
**Development date:** Unknown (see Day 5 date note above).
**Work completed:** Added report creation and private report snapshot persistence.
**Technical implementation:** The report route recalculates after server validation and persists workload input plus the result in `tokenwise_reports`. Migration `supabase/migrations/20261216000001_tokenwise_reports.sql` enables RLS and grants table access to `service_role`, without an anonymous read policy. The operator previously reported this migration applied; live database state was not independently queried during this log update.
**Verification/results:** Report API and store tests use mocked Supabase responses. No live Supabase request or database write was made by the tests.

### Entry 4 — Public reports and sharing
**Development date:** Unknown (see Day 5 date note above).
**Work completed:** Added public UUID report pages, share links, metadata, and generated Open Graph images.
**Technical implementation:** Server-side report lookup validates the UUID and serializes an allowlisted public summary from the saved result; it does not recalculate or return the raw database record. The URL uses `NEXT_PUBLIC_APP_URL`. The page metadata and `next/og` image use the public summary and omit lead/contact fields. UUID links are bearer links; authentication, expiry, and revocation are not implemented.
**Verification/results:** Public serializer and page/OG tests use mocked report data. They verify invalid/missing report behavior and private-field exclusion. No deployed social-crawler or live database check is claimed.

### Entry 5 — Lead capture and confirmation email
**Development date:** Unknown (see Day 5 date note above).
**Work completed:** Added optional lead capture associated with a saved report and an opt-in-free confirmation email flow.
**Technical implementation:** `POST /api/leads` validates a strict request, checks the report, rate-limits using an HMAC of the trusted proxy IP, persists in the private `tokenwise_leads` table, then requests a confirmation from Resend. Provider acceptance is represented separately from guaranteed delivery; failures do not expose provider errors. Migration `supabase/migrations/20261216000002_tokenwise_leads.sql` defines the private table, unique report/email index, and rate-limit RPC. At the last recorded status, this migration had not been applied. Resend sender/API configuration and live delivery remain pending external configuration.
**Verification/results:** Lead route/store/email/form tests mock Supabase and Resend. No real email was sent. The migration was not applied by tests or during this work.

### Entry 6 — Day 5 journey regression coverage
**Development date:** Unknown (see Day 5 date note above).
**Work completed:** Added a mocked end-to-end-style regression journey and expanded coverage across workload, results, report persistence, public reports, and lead handling.
**Technical implementation:** Vitest runs with the Node environment; provider, database, and email boundaries use mocks. The journey test exercises the connected flows represented by its fixtures. This is not Playwright or real-browser automation.
**Verification/results:** The recorded full suite result is **103 tests passed across 16 test files**. The latest recorded `npm.cmd run lint` and `npm.cmd run typecheck` passed; `npm.cmd run build` passed in the Day 5 Task 6 verification record. External OpenAI, Supabase, and Resend calls were mocked; deployment and live integration were not verified.

**Learned:** Keeping the authoritative calculation on the server prevents client-supplied prices or savings from becoming trusted report data. Public serialization needs a dedicated allowlist, while private report and lead records stay behind server-only Supabase access. Test coverage here is mocked integration coverage, not a substitute for real-browser, deployment, migration-state, or provider verification.
**Stuck on / pending:** The lead migration still needs to be applied before lead persistence can operate in a database. OpenAI, Supabase, Resend sender-domain, canonical URL, and hosting configuration must be supplied in the deployment environment. Live service connectivity, email delivery, deployment, and browser automation remain unverified/not implemented.
**Tomorrow:** Day 6 work is not recorded in this repository yet; do not infer or pre-document future work.

## Day 6 — YYYY-MM-DD
**Hours worked:** TODO
**Shipped today:** TODO
**Learned:** TODO
**Stuck on:** TODO
**Tomorrow:** TODO
