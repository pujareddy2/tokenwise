# DAY1_REQUIREMENTS.md — TokenWise (LLM Cost Optimizer)

**Project Name:** TokenWise  
**Sponsor Company (Fictional):** Meterline  
**Assignment:** Web Development Intern Assignment — Round 1 (6-Day Take-Home)  
**Source of Truth:** Original Round 1 Assignment Brief (Pages 1–8)  
**Document Purpose:** Complete requirements extraction, dependency mapping, ambiguity log, and traceability matrix prior to application coding.

---

## 1. Product Overview

**TokenWise** is a free, zero-login web application built for **Meterline** (a fictional company that sells committed-use LLM API capacity at a discount and operates a model-routing gateway).

Most engineering teams pick a single frontier LLM at launch and never revisit that decision—sending routine tasks (classification, extraction, tagging, summarization) to expensive frontier models without using prompt caching, batch pricing, or routing. TokenWise lets any engineer or founder quantify their current monthly/annual LLM API spend and immediately see an actionable, defensible optimization breakdown.

### End-to-End Core Flow
1. A cold visitor arrives from a tweet, newsletter, or Hacker News.
2. They describe their LLM workload (either via a **plain-English AI intake box** or a **structured multi-line workload form**).
3. They immediately receive a **deterministic cost breakdown**: current spend, recommended model downgrades, missed pricing levers (prompt caching, batch pricing, routing, Meterline committed capacity), and monthly/annual savings.
4. **After** viewing results, they can enter their email (plus optional company details) to save/receive the report; high-savings leads (`> $1,000/month`) are prominently offered a call with Meterline, while low-savings/already-efficient users (`< $50/month`) are honestly informed and offered a price-drop alert signup.
5. Each report gets a **unique public shareable URL** (with email and company name stripped) and a **dynamically generated Open Graph (OG) image** for social sharing (the primary viral growth loop).

---

## 2. Target Users

- **Cold Visitors / Direct Users:** Software engineers, AI/ML engineers, technical founders, and engineering leads building products on LLM APIs who want to understand and reduce their monthly API bill without signing up for an account.
- **Meterline Sales Leads (High-Value Segment):** Engineering teams and startups running large, unoptimized LLM workloads (specifically those with `> $1,000/month` in potential savings) who are candidates for Meterline's committed-use capacity and routing gateway.
- **Customer Validation Cohort (Required for Research):** Three real individuals who currently pay for LLM APIs (developers, founders, or engineering leads) interviewed for 10–15 minutes each (`CUSTOMER_CONVERSATIONS.md`).

*(Note: Specific ICP job title, company stage, trigger event, and community channels will be finalized in `GTM.md`.)*

---

## 3. Business Objective

1. **Product Hunt Launch Readiness:** Ship a polished, credible, free developer utility suitable for a Product Hunt launch next month.
2. **Lead Generation for Meterline:** Capture qualified leads *after* delivering instant value—specifically identifying and routing high-savings teams (`> $1,000/month` savings) to book a call with Meterline.
3. **Trust-First Positioning:** Build credibility with technical buyers through transparent, deterministic math, cited official pricing (`PRICING_SOURCES.md`), benchmark-backed model tiers (`MODEL_TIERS.md`), and honest reporting when savings are negligible (`< $50/month`).
4. **Viral Growth Loop:** Drive organic acquisition via public shareable report URLs (`/r/[id]` or equivalent) paired with dynamic OG images and Twitter/X cards showcasing real savings figures.

---

## 4. Six Mandatory MVP Features

> **Scope Boundary:** Only the six features below belong to the MVP. Bonus features listed in the brief (*live spot-check, usage CSV import, automated price-change alerts, embeddable `<script>` widget, launch post*) are explicitly **excluded** from MVP until all six MVP features, tests, CI, deployment, and documentation are complete and verified end-to-end.

### MVP-1: Workload Input
- Support multi-line workloads (e.g., Line 1: *"chat assistant on Model A"*, Line 2: *"nightly summarisation on Model B"*).
- Collect 7 required dimensions per line:
  1. Current provider and model
  2. Requests per month
  3. Average input tokens per request and average output tokens per request
  4. Task type: `chat`, `classification/extraction`, `summarisation`, `code generation`, `RAG/Q&A`, or `agentic/multi-step`
  5. Quality requirement: `"must stay frontier"`, `"good enough is fine"`, or `"cheapest that works"`
  6. Share of input that is a repeated prefix (system prompt / shared context) — for caching math
  7. Share of requests that can wait up to 24 hours — for batch pricing math
- Persist form state across page reloads (e.g., `localStorage` / URL state).
- Support full manual entry and editing without requiring AI.

### MVP-2: Plain-English Intake (The Required AI Feature)
- Provide a natural-language text box where users describe their workload in plain English.
- Call an LLM server-side to convert the description into structured workload lines matching MVP-1.
- Enforce structured/JSON output and validate against a strict Zod schema in TypeScript code.
- Present extracted fields to the user for **review and editing before any cost is calculated**.
- Visually **mark which values were inferred** by the LLM versus explicitly provided.
- Gracefully fall back to the manual form with a clear error/notice if the LLM call fails, times out, returns invalid schema data, or hits the daily spend cap.
- Ensure the entire application works with AI turned off.
- Document full prompts, schema, rationale, and failed iterations in `PROMPTS.md`.

### MVP-3: Deterministic Cost Engine
- 100% deterministic TypeScript logic (no LLM calls in cost calculation or recommendations).
- Per workload line, compute:
  1. Current monthly cost from published per-token prices (`PRICING_SOURCES.md`).
  2. **Model downgrade** savings: cheapest models whose quality tier satisfies the user's quality requirement for that task type (`MODEL_TIERS.md`).
  3. **Prompt caching** savings: savings on repeated prefix share using each provider's real cache pricing (write & read).
  4. **Batch pricing** savings: savings on traffic share deferrable up to 24 hours.
  5. **Routing** savings: savings if an easy subset of requests goes to a small model and the remainder stays on the primary model (must state assumed split and rationale).
  6. **Meterline committed capacity**: flat **20% off list price** added on top (must state this assumption explicitly).
- Prevent double-counting across interacting levers (e.g., do not calculate caching savings on a model that was just replaced); explicitly show and document the order of lever application and why.

### MVP-4: Results Page
- Big, clear headline figures: **Current monthly spend**, **Optimised monthly spend**, and **Annual savings**.
- Per-line breakdown: `current model & cost → recommended change → savings`, accompanied by a **one-sentence reason**.
- Comparison of the **top three model options** for each line (price, quality tier, trade-off).
- Visual chart showing each lever's contribution (`downgrade`, `caching`, `batch`, `routing`, plus Meterline committed capacity).
- Conditional high/low savings UX:
  - Savings **> $1,000/month**: Surface Meterline prominently as the way to capture more of those savings (call/demo CTA).
  - Savings **< $50/month** or already-efficient setup: State this honestly without inventing savings; offer a *"tell me when prices drop for my stack"* signup instead.
- High visual polish designed to be screenshotted and shared.

### MVP-5: Lead Capture, Storage, and Abuse Protection
- Collect lead capture **only after** the user has seen their results (no login gate).
- Fields: **Email** (required), optional **company name**, **role**, and **monthly LLM spend band**.
- Persist leads and reports in **Supabase PostgreSQL**.
- Send a transactional email via **Resend** containing a link to the user's report.
- Abuse protection on **both** the lead form endpoint and the LLM intake endpoint:
  - Per-IP rate limiting.
  - Maximum input length enforcement.
  - Hard daily spend cap on the LLM API key (**≤ $5/day**).
  - Document abuse-protection architecture and exact UX behavior when the daily cap is hit.

### MVP-6: Shareable Result URL
- Assign each report a unique public URL.
- Strip **email** and **company name** from the public view while displaying models, volumes, and savings.
- Dynamically generate an **Open Graph (OG) image** displaying the calculated savings figure.
- Include **Twitter/X card meta tags** for rich social previews.

---

## 5. Provider and Model Requirements

1. **Minimum 6 Providers** (current as of submission week):
   - OpenAI
   - Anthropic
   - Google (Gemini)
   - Mistral
   - DeepSeek
   - At least one open-weight model served by a hosted provider (e.g., Llama on Groq or Together)
2. **Three Tiers per Provider (Minimum 18 Models):**
   - Flagship model
   - Mid-tier model
   - Smallest model
3. **Pricing Provenance (`PRICING_SOURCES.md`):**
   - Every per-token price, prompt caching price (write/read per 1M tokens), and batch discount must trace to an official pricing URL with the exact check date (`YYYY-MM-DD`).
   - No fabricated or estimated prices without explicit official sourcing.
4. **Tier & Benchmark Provenance (`MODEL_TIERS.md`):**
   - Models grouped into quality tiers **per task type** (`chat`, `classification/extraction`, `summarisation`, `code generation`, `RAG/Q&A`, `agentic/multi-step`).
   - Every placement backed by a public benchmark, leaderboard, or official provider documentation link, plus explicit notes where engineering judgment was applied.

---

## 6. AI Intake Requirements

| Aspect | Requirement |
|---|---|
| **Scope** | Plain-English workload parsing is the **only** required AI feature (and only place LLM is allowed in MVP). |
| **Execution** | Server-side only (Next.js Route Handler / Server Action); API key never exposed in client bundle or repo. |
| **Output Format** | Structured / JSON output validated against a Zod schema in application code. |
| **Inferred Fields** | Extracted structure must flag which values were inferred vs. directly stated. |
| **Human-in-the-Loop** | User must be able to review and edit all extracted fields **before** cost calculation runs. |
| **Fallback** | On API failure, timeout, schema validation failure, or daily cap exhaustion, fall back cleanly to the manual form with a clear user-facing message. App must work fully with AI disabled. |
| **Abuse & Cost Guardrails** | Per-IP rate limit, strict max character length on intake prompt, hard daily spend cap **≤ $5/day**, bounded timeout/latency. |
| **Documentation** | Full system/user prompts, JSON/Zod schema, design rationale, and failed prompt attempts documented in `PROMPTS.md`. |

---

## 7. Cost Engine Requirements

1. **Determinism:** Pure TypeScript module (`src/lib/cost-engine/...` or equivalent) with zero network or LLM dependencies.
2. **Baseline Calculation:** Exact monthly spend from `requests/month`, `avg input tokens`, `avg output tokens`, and official model input/output per-1M-token rates.
3. **Five Optimization Levers:**
   - **Model Downgrade:** Select cheapest model(s) meeting the line's `qualityRequirement` for its `taskType`.
   - **Prompt Caching:** Compute savings on `repeatedPrefixShare` using target model's real cache write/read rates (or zero if provider/model lacks caching).
   - **Batch Pricing:** Compute savings on `batchEligibleShare` (deferrable up to 24h) using target model's real batch pricing discount (or zero if unsupported).
   - **Model Routing:** Compute savings from splitting traffic between a small model (easy queries) and primary model (hard queries), with an explicitly stated split percentage and engineering justification.
   - **Meterline Committed Capacity:** Apply flat **20% off list price** on top and explicitly disclose this assumption in both code/UI and docs.
4. **Non-Double-Counting Rule:**
   - Levers interact sequentially and cannot claim overlapping savings on the same spend twice (e.g., prompt caching savings must be computed on the recommended model's price, not the abandoned expensive model; routing vs. downgrade must not double-count the same token pool; batch and caching interaction must follow provider billing rules).
   - The Results Page and documentation must clearly display the **exact order** levers are applied and why.
5. **Top-3 Options:** Return the top three eligible model candidates per workload line with price, quality tier, and trade-off summary.

---

## 8. Results Page Requirements

- **Above-the-Fold Headlines:** Current monthly spend, Optimised monthly spend, and Annual savings prominently displayed.
- **Per-Line Breakdown:** Show `current model & cost → recommended change → savings` with a concise **one-sentence reason** per line.
- **Top 3 Model Options Table/Cards (per line):** Compare price, quality tier, and explicit trade-off for each of the top 3 models.
- **Lever Contribution Chart:** Visual breakdown showing dollar/percentage contribution of each lever (downgrade, caching, batch, routing, and Meterline committed capacity).
- **Threshold-Driven Messaging & CTAs:**
  - **> $1,000/month savings:** Prominent Meterline CTA (book a call / capture committed-use & routing savings).
  - **< $50/month savings or already optimal:** Honest message confirming efficiency (never fabricate artificial savings) + email signup for *"tell me when prices drop for my stack"*.
- **Shareability & Aesthetics:** Built for screenshots (clear hierarchy, crisp typography, accessible contrast, clean layout) and one-click sharing.

---

## 9. Lead Capture and Security Requirements

- **No Login Gate:** Entire calculator, AI intake, and results view must be usable anonymously.
- **Post-Results Lead Form:**
  - Email (required, validated).
  - Optional: Company name, Role, Monthly LLM spend band.
  - Supports both high-intent Meterline/report-save flow and low-savings price-drop alert flow.
- **Persistence & Email:**
  - Stored in **Supabase PostgreSQL** (via server-side client with service role key / secure server credentials kept strictly on server).
  - Transactional email sent via **Resend** containing the shareable/saved report link.
- **Abuse Protection (Both LLM Intake & Lead Form):**
  - Per-IP rate limiting (e.g., sliding window / fixed window backed by Supabase).
  - Maximum input length validation (Zod + server enforcement) on intake text and form fields.
  - Hard daily spend cap on LLM key (**≤ $5.00/day**): track cumulative daily token/cost usage server-side before dispatching LLM requests and reject new AI intake calls with a clear fallback-to-manual message once the cap is reached.
- **Secret & Bundle Hygiene:**
  - Zero API keys, DB service keys, or Resend keys in Git or `NEXT_PUBLIC_*` client bundle.
  - No private dependencies or closed-source libraries.

---

## 10. Shareable Report Requirements

- **Public URL Route:** Unique public URL per saved/shareable report (e.g., `/report/[id]` or `/r/[id]`).
- **PII Stripping:** Public payload and rendered HTML **must omit** email address and company name. Only workload models, volumes, configurations, lever math, and savings figures are displayed.
- **Dynamic OG Image:** Server-generated OG image endpoint (e.g., `next/og`) rendering the headline savings figure and key breakdown cleanly at `1200×630`.
- **Social Meta Tags:** Open Graph (`og:title`, `og:description`, `og:image`, `og:url`) and Twitter/X Card (`twitter:card = summary_large_image`, `twitter:title`, `twitter:description`, `twitter:image`) tags on the shareable route so links expand into rich previews on X, Slack, LinkedIn, and Discord.

---

## 11. Technical Constraints

| Constraint | Requirement |
|---|---|
| **Frontend Framework** | Next.js (App Router) — justified in `ARCHITECTURE.md`. |
| **Language** | TypeScript (strict typing). |
| **Styling & Components** | Tailwind CSS + shadcn/ui (no Wix/Webflow/Framer/Bubble, no prebuilt dashboard templates). |
| **Database** | Supabase PostgreSQL. |
| **Schema Validation** | Zod. |
| **Transactional Email** | Resend. |
| **Deployment** | Vercel (public, reachable production URL). |
| **CI/CD** | GitHub Actions (`.github/workflows/ci.yml`). |
| **Testing Stack** | Vitest + React Testing Library. |
| **Mobile Lighthouse** | On deployed URL: **Performance ≥ 85**, **Accessibility ≥ 90**, **Best Practices ≥ 90**. |
| **State Persistence** | Workload form state persists across page reloads. |
| **Cost Safety** | Impossible for visitors to spend **> $5/day** on the LLM key. |
| **Security** | No secrets in repo or client bundle; all LLM calls server-side. |
| **Dependencies** | Public open-source packages only; no private dependencies or closed-source libraries. |

---

## 12. Testing Requirements

- **Minimum Automated Test Count:** **8 tests** (all documented in `TESTS.md` with file name, coverage description, and execution command).
- **Mandatory Breakdown:**
  - **≥ 5 tests on the deterministic cost engine**, explicitly including **at least 1 test proving optimization levers are not double-counted**.
  - **≥ 2 tests on validating LLM output** (valid structured payload parsing, inferred field handling, invalid/malformed JSON/schema rejection & fallback behavior).
  - Additional unit/component/integration tests (e.g., PII stripping on public report endpoint, React Testing Library UI tests for form/results) to strengthen coverage.
- **CI Execution:** `.github/workflows/ci.yml` must run **lint**, **type-check**, and **automated tests** on every push to `main`. The latest commit on `main` at submission must show green checks.

---

## 13. Deployment Requirements

1. **Live Reachable Deployment:** Deployed on **Vercel**; reachable externally without authentication walls (localhost screenshots are rejected).
2. **Public GitHub Repository:** Contains all source code, tests, CI workflow, and all required root Markdown files.
3. **Demo & Visual Proof:** `README.md` must include **3+ screenshots** and a **demo video link**, plus a direct link to the deployed URL.
4. **Environment Documentation:** `README.md` quick start must list installation, local run, deployment instructions, and all required environment variables.
5. **Lighthouse Audit Verification:** Verify Mobile Lighthouse on the live Vercel URL (`Performance ≥ 85`, `Accessibility ≥ 90`, `Best Practices ≥ 90`).
6. **Final Submission:** Single Google Form submission containing GitHub repo URL, live deployed URL, and all root deliverables (missing any item causes automatic rejection).

---

## 14. Engineering Deliverables (Exact Root Filenames)

| File | Mandatory Contents & Constraints |
|---|---|
| `README.md` | 2–3 sentences on what we built & who it's for; 3+ screenshots + demo video link; Quick start (install, run locally, deploy, env vars); **"Decisions"** section with **5 trade-offs** and why; link to deployed URL. |
| `ARCHITECTURE.md` | System diagram (Mermaid or ASCII); data flow from plain-English input to final report; why Next.js/TS/Tailwind/Supabase/Resend/Vercel stack was chosen; how LLM cost and latency are bounded; what changes to scale to **10,000 reports/day**. |
| `BUILD_LOG.md` | **6 daily entries** (one per day for all 6 days) using exact heading/fields: `## Day N — YYYY-MM-DD`, `**Hours worked:**`, `**Shipped today:**`, `**Learned:**`, `**Stuck on:**`, `**Tomorrow:**`. Days off must have `Hours worked: 0` + 1-line reason. Cross-checked against git log. |
| `RETRO.md` | All **5 questions**, **150–400 words each**: (1) hardest bug & investigation; (2) reversed decision & why; (3) intake prompt evolution with one breaking input & fix; (4) AI coding tools used, what wasn't trusted, and one mistake caught; (5) 1–10 self-rating on discipline, code quality, design sense, problem-solving, product thinking with 1-sentence reason each. |
| `TESTS.md` | Every automated test: file name, what it covers, how to run it. Minimum 8 tests (≥ 5 cost engine incl. non-double-counting proof, ≥ 2 LLM output validation). |
| `.github/workflows/ci.yml` | GitHub Actions workflow running lint, type-check, and tests on every push to `main`; latest commit must be green. |
| `PRICING_SOURCES.md` | Every price in the engine using exact format (`- <model>: input $X / output $Y per 1M tokens — <pricing URL> — checked YYYY-MM-DD`; prompt caching write/read rates + URL + date). |
| `MODEL_TIERS.md` | Quality tiers per task type with a public benchmark, leaderboard, or provider doc URL for each placement, plus notes on where judgment was used. |
| `PROMPTS.md` | Full LLM prompt(s), output schema, why written that way, and what was tried that didn't work. |

---

## 15. Entrepreneurial Deliverables (Exact Root Filenames)

| File | Mandatory Contents & Constraints |
|---|---|
| `GTM.md` | **300–700 words.** Exact target user (job title + company stage, not "AI startups"); moment they need this (what just happened + what they search for); specific online communities, newsletters, Discord servers, X lists; concrete 0-budget plan to get first **100 users in 30 days**; **one distribution channel only Meterline could use**; what good week-1 numbers look like. |
| `UNIT_ECONOMICS.md` | **300–700 words.** Converted customer LTV (state margin & contract size assumptions); CAC per GTM channel; required conversion rates (`report → call booked → paying customer`) to be profitable; what must be true for **$1M ARR in 18 months**; explicit math shown. |
| `CUSTOMER_CONVERSATIONS.md` | **3 real conversations**, **150–300 words each** (10–15 min interviews with real people who pay for LLM APIs: devs, founders, eng leads). Per person: name/initials, role, company stage, approx monthly LLM spend, **3+ direct quotes**, most surprising insight, and what it changed in the product. **Fabrication = instant rejection.** |
| `LANDING_COPY.md` | Hero headline (**≤ 10 words**); subheadline (**≤ 25 words**); primary CTA copy; social proof block (mocked acceptable if explicitly labeled mocked); FAQ with **5 real questions** including *"Is my data stored?"* and *"How accurate is this?"*. |
| `METRICS.md` | **200–500 words.** North Star metric + why (explicitly not DAU, since users visit a few times/year); **3 input metrics** driving it; what to instrument first; threshold number that would trigger changing direction. |

---

## 16. Git History & Timeline Requirements

- **6-Day Window:** Release date to Release date + 6 days, **11:59 PM IST**. Late submissions are not reviewed.
- **No Clarifications During Window:** Handling ambiguity is explicitly part of the evaluation; document assumptions in `BUILD_LOG.md`.
- **Distinct Commit Days:** Commits across **at least 5 distinct calendar days** within the 6-day window, verified automatically via:
  ```bash
  git log --pretty=format:"%ad" --date=short | sort -u | wc -l
  ```
- **Commit Format:** Conventional Commits (`feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`) with meaningful descriptions (no `"update"` or `"wip"`).
- **Consistency Audit:** `git log` timestamps and work progression are directly compared against `BUILD_LOG.md`.

---

## 17. Evaluation Rubric (100 Points Total)

| Dimension | Weight | Evaluation Focus |
|---|---|---|
| **Entrepreneurial thinking** | **25** | `GTM.md`, `UNIT_ECONOMICS.md`, 3 real `CUSTOMER_CONVERSATIONS.md`, `LANDING_COPY.md`, `METRICS.md` showing founder-level thinking. |
| **Engineering skills** | **15** | Clean git history (5+ days, Conventional Commits), green CI, 8+ working tests, live deployment, mobile Lighthouse scores. |
| **Thinking** | **15** | Depth in `ARCHITECTURE.md`, specific/honest `RETRO.md` answers, non-trivial trade-offs in `README.md` Decisions. |
| **Programming skills** | **15** | Readable TypeScript, clean abstractions, solid validation, zero bugs on the main user path. |
| **AI judgment** | **10** | Reliable plain-English intake with Zod validation, inferred markers, graceful fallback, bounded $5/day cost, AI kept strictly out of deterministic math. |
| **Cost engine quality** | **10** | Defensible model tiers, verified pricing citations, non-double-counting lever logic an LLM budget owner agrees with. |
| **Discipline and effort** | **10** | 6 dated `BUILD_LOG.md` entries, commits on 5+ distinct days, all 6 MVP features polished. |

---

## 18. Risks, Dependencies, and Ambiguities

### Key Feature & Execution Dependencies
1. **Pricing & Tier Research → Cost Engine:** `PRICING_SOURCES.md` and `MODEL_TIERS.md` must be verified from official docs/leaderboards before finalizing model catalog constants and deterministic math.
2. **Canonical Zod Workload Schema → AI Intake & Manual UI:** Both the plain-English intake API and manual form must share the exact same TypeScript types and Zod constraints so extracted fields map seamlessly into editable rows.
3. **Database & Abuse Protection → Intake, Lead Capture & Share URLs:** Supabase tables (reports, leads, rate limits, daily LLM spend tracking) underpin AI intake caps, lead persistence, Resend emails, and `/r/[id]` share pages.
4. **Customer Conversations (Calendar Risk) → Product & Entrepreneurial Docs:** Scheduling and conducting 3 real 10–15 minute interviews takes calendar time; outreach must begin on Day 1 so insights genuinely shape product changes and `GTM.md`/`CUSTOMER_CONVERSATIONS.md`.
5. **5+ Commit Days & Daily Build Log:** Missing early daily commits cannot be fixed retroactively without failing automated git-history checks.

### Technical & Product Risks
- **Lighthouse Performance vs. Rich Charts/UI:** Heavy client-side charting libraries can drop mobile Lighthouse Performance below 85. Mitigation: server-render initial shell, keep client bundle minimal, use lightweight SVG/CSS or minimal chart rendering.
- **Daily $5 LLM Cap Bypass via Concurrency or Retries:** Concurrent requests could overshoot if spend isn't tracked atomically or conservatively. Mitigation: use a cheap structured-output model, cap `max_tokens` and `maxInputLength`, enforce per-IP rate limits, and reserve estimated max request cost atomically in Supabase before calling the LLM.
- **OG Image Cold-Start / Font Loading Failures:** Dynamic OG rendering on Vercel Edge/Node can break if fonts or missing report IDs aren't handled. Mitigation: test OG image endpoint directly and verify with meta preview validators.

### Ambiguous Requirements Needing Documented Assumptions
Per ground rules (*"Make a reasonable assumption, write it in BUILD_LOG.md, and move on"*), the following ambiguities must be explicitly resolved and documented before/during implementation:
1. **Order of Lever Application & Interaction Rules:** Exactly how **model downgrade** vs. **routing** interact (e.g., whether routing applies on the original/downgraded pair or is evaluated as a separate lever on the non-downgraded baseline, and how prompt caching + batch discounts stack on a provider's billing rules—such as whether batch applies to cached read tokens or only uncached input/output tokens).
2. **Routing Split Percentage:** Exact default split assumed between small model and primary model (e.g., 70% easy / 30% hard, or task-dependent) and its empirical rationale.
3. **Prompt Caching Hit Rate / Write Amortization:** How repeated prefix caching accounts for occasional cache writes/TTL expiration vs. steady-state cache reads.
4. **Meterline 20% Committed Capacity Base:** Whether the flat 20% off list price is applied to the post-downgrade/post-cache/post-batch optimized cost or strictly as 20% off list token price on top of architectural levers without double-counting provider discounts.
5. **Mid-Savings Band ($50–$1,000/month) CTA:** Brief specifies `> $1,000/mo` (Meterline call CTA) and `< $50/mo` (honest notice + price-drop alert). The `$50–$1,000/mo` UX needs an explicit product decision.
6. **Public Share URL Lifecycle:** Whether a shareable public URL is generated automatically on calculation (so anyone can share without entering email) or created on "Save/Share", while strictly ensuring email and company name are never exposed publicly.
7. **Submission Calendar Dates:** Confirm exact release date and 6-day deadline timestamp (`YYYY-MM-DD 23:59 IST`) in `BUILD_LOG.md`.

---

## 19. Requirement Traceability Matrix

| Req ID | Exact Assignment Requirement / Faithful Summary | Planned Implementation (TokenWise Stack) | How We Will Verify Completion | Priority |
|---|---|---|---|---|
| **REQ-01** | Free web app with unique product name, zero login required, email asked only after results are shown. | Next.js App Router landing + calculator flow (`TokenWise`) accessible immediately; lead capture section rendered only on Results view. | Manual E2E check: complete calculation & view full breakdown without auth/email. | **P0** |
| **REQ-02** | Support current models from ≥ 6 providers (OpenAI, Anthropic, Google Gemini, Mistral, DeepSeek, + ≥ 1 hosted open-weight e.g. Llama on Groq/Together) with flagship, mid-tier, and smallest per provider. | Typed model catalog (`src/data/models.ts`) containing ≥ 18 models (3 tiers × 6+ providers) synced with `PRICING_SOURCES.md` & `MODEL_TIERS.md`. | Vitest assertion checking ≥ 6 providers and 3 tier entries per provider; manual audit against `PRICING_SOURCES.md`. | **P0** |
| **REQ-03** | Multi-line workload input collecting provider/model, requests/mo, avg input/output tokens, task type (6 types), quality requirement (3 tiers), repeated prefix share, 24h batch-eligible share. | React workload editor with add/remove/edit lines, Tailwind + shadcn/ui inputs, shared Zod schema validation. | React Testing Library test adding/editing multiple lines + Zod validation check for all 7 fields. | **P0** |
| **REQ-04** | Form state must persist across page reloads. | Persist workload lines & active state to `localStorage` (hydrated safely in Next.js client component without hydration mismatch). | Manual/RTL test: populate lines, reload page, verify state restores identically. | **P0** |
| **REQ-05** | Plain-English intake text box calling server-side LLM with structured/JSON output validated in code via schema. | Next.js API route (`/api/intake`) enforcing Zod structured output schema on LLM response; API key server-side only. | ≥ 2 Vitest tests validating Zod schema parsing & rejection of malformed/out-of-range LLM outputs. | **P0** |
| **REQ-06** | Show extracted intake fields for user review and editing before cost calculation; mark which values were inferred. | Intermediate review UI pre-populating editable workload lines with `"Inferred"` badges/tags on fields marked inferred by intake parser. | Component test & manual check confirming inferred badges display and values are editable before calculation. | **P0** |
| **REQ-07** | Graceful fallback to manual form on LLM failure, timeout, invalid output, or AI disabled; tool works without AI. | Try/catch + timeout (`AbortController`) + Zod validation in `/api/intake`; clear fallback banner opening manual workload form; full calculator works independently. | Automated test simulating invalid LLM output/timeout + manual test with LLM key disabled. | **P0** |
| **REQ-08** | Document full LLM prompt(s), output schema, rationale, and failed attempts in `PROMPTS.md`. | Author `PROMPTS.md` at repo root synced directly with prompt constants & Zod schema in codebase. | File existence & content audit against actual `/api/intake` prompt code. | **P0** |
| **REQ-09** | Deterministic cost engine (no AI in math) calculating current monthly cost, downgrade, caching, batch, routing (stated split + rationale), and Meterline 20% committed capacity discount. | Pure TypeScript engine (`src/lib/cost-engine/`) computing baseline and each lever deterministically from catalog & tier matrices. | ≥ 5 Vitest unit tests covering baseline math, downgrade eligibility, caching, batch, routing, and 20% Meterline layer. | **P0** |
| **REQ-10** | Prevent double-counting across interacting levers; show order of application and why. | Sequential pipeline where each lever operates on remaining eligible spend/model; pipeline steps & rationale returned by engine and displayed on Results page. | Dedicated Vitest unit test proving combined optimized savings cannot overlap or double-count (e.g., caching uses downgraded model rates, not replaced model). | **P0** |
| **REQ-11** | Defensible model tiers per task type backed by public benchmarks/leaderboards/docs in `MODEL_TIERS.md`, and verified prices in `PRICING_SOURCES.md`. | Research real current prices & benchmarks before coding; populate `PRICING_SOURCES.md` and `MODEL_TIERS.md` with official URLs and check dates. | Manual spot-check of every URL, date, and rate against `src/data/models.ts`. | **P0** |
| **REQ-12** | Results page: headline numbers (current/mo, optimised/mo, annual savings), per-line breakdown + 1-sentence reason, top 3 model options per line, lever contribution chart. | Dedicated Results UI (`src/components/results/`) with clear KPI cards, per-line cards, top-3 comparison table, and lightweight SVG/CSS lever chart. | Visual review + RTL component test verifying headline numbers, per-line reasons, top-3 table, and chart render. | **P0** |
| **REQ-13** | Honest threshold logic: `> $1,000/mo` surfaces Meterline call CTA prominently; `< $50/mo` or optimal states so honestly and offers price-drop alert signup. | Conditional CTA component driven by deterministic `totalMonthlySavings` and `isAlreadyOptimal` flags. | Unit/RTL tests for `> $1,000/mo`, `$50–$1,000/mo`, and `< $50/mo` branches. | **P0** |
| **REQ-14** | Lead capture (email + optional company, role, monthly spend band) persisted in real DB + transactional email with report link. | Supabase PostgreSQL tables (`reports`, `leads`) written via server API route (`/api/leads`) + Resend transactional email containing report URL. | Integration test / live E2E test submitting lead form, verifying DB row in Supabase and email receipt via Resend. | **P0** |
| **REQ-15** | Abuse protection on lead form & LLM endpoint: per-IP rate limiting, max input length, hard ≤ $5/day spend cap on LLM key + documented cap behavior. | Server-side IP rate limiter + Zod max-length constraints + atomic daily LLM cost ledger in Supabase capping spend `< $5.00/day` and returning `429`/`503` fallback signal. | Automated API tests for oversized input, rate-limit rejection, and daily-cap cutoff; documentation in `ARCHITECTURE.md`. | **P0** |
| **REQ-16** | Shareable unique public URL stripping email & company name while showing models, volumes, and savings; dynamic OG image + Twitter/X card tags. | Next.js dynamic route `/r/[id]` fetching sanitized public DTO (never selecting/returning PII), plus `/api/og/[id]` (`next/og`) and `generateMetadata` OG/Twitter tags. | Verify `/r/[id]` network/HTML payload contains zero email/company strings; test OG image URL returns valid PNG with savings figure. | **P0** |
| **REQ-17** | Mobile Lighthouse on live Vercel URL: Performance ≥ 85, Accessibility ≥ 90, Best Practices ≥ 90. | Semantic HTML, accessible labels/contrast (shadcn/ui), minimal client JS, Next.js Image/font optimization, deployed on Vercel. | Run Lighthouse mobile audit on live deployed URL and record passing scores. | **P0** |
| **REQ-18** | Minimum 8 automated tests (≥ 5 cost engine incl. non-double-counting, ≥ 2 LLM output validation) documented in `TESTS.md` and green in `.github/workflows/ci.yml`. | Vitest + React Testing Library test suite, `TESTS.md` inventory, GitHub Actions CI running `lint`, `typecheck`, and `test` on push to `main`. | Run `npm test` locally + verify green GitHub Actions workflow run on latest `main` commit. | **P0** |
| **REQ-19** | All 9 Engineering root deliverables (`README.md`, `ARCHITECTURE.md`, `BUILD_LOG.md`, `RETRO.md`, `TESTS.md`, `.github/workflows/ci.yml`, `PRICING_SOURCES.md`, `MODEL_TIERS.md`, `PROMPTS.md`) meeting exact formatting & word-count rules. | Draft and verify each file continuously across Days 1–6 (live screenshots + demo video added on Day 6). | Checklist audit of filenames, exact headings/formats (`BUILD_LOG.md`, `PRICING_SOURCES.md`), word counts, and content completeness. | **P0** |
| **REQ-20** | All 5 Entrepreneurial root deliverables (`GTM.md`, `UNIT_ECONOMICS.md`, `CUSTOMER_CONVERSATIONS.md`, `LANDING_COPY.md`, `METRICS.md`) including 3 real customer interviews. | Conduct 3 real 10–15 min interviews with LLM API payers starting Day 1; draft all 5 files within exact word-count and rubric constraints. | Audit word counts, real quote/change requirements, explicit unit-economics math, and hero/subheadline/FAQ rules. | **P0** |
| **REQ-21** | Git commits on ≥ 5 distinct calendar days using meaningful Conventional Commits matching `BUILD_LOG.md`, submitted before Day 6 11:59 PM IST. | Daily commits from Day 1 through Day 6 with `feat:`/`fix:`/`docs:`/`test:`/`chore:` prefixes and matching daily `BUILD_LOG.md` entries. | Run `git log --pretty=format:"%ad" --date=short \| sort -u \| wc -l` (must be ≥ 5) and inspect commit log quality. | **P0** |
