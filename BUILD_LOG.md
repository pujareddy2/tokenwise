# BUILD_LOG.md — 6-Day Engineering Build Log

> **Format Rules:** Keep one entry per day for all 6 days using the exact headings and fields below. Compare daily entries with actual `git log` commits. If a day is taken off, record `Hours worked: 0` and a one-line reason. Never pad or fabricate entries.

## Day 1 — 2026-12-16
**Hours worked:** 1
**Shipped today:** Extracted all assignment requirements into `DAY1_REQUIREMENTS.md`, designed the system blueprint in `ARCHITECTURE_PLAN.md`, initialized the `tokenwise` Next.js 16 + TypeScript + Tailwind + ESLint repository, ran initial official pricing and benchmark research across 6 providers (`research/model-catalogue.csv`, `research/benchmark-research.md`, `PRICING_SOURCES.md`, `MODEL_TIERS.md`), created the 14 root deliverable templates and `.github/workflows/ci.yml`, and completed an independent engineering review (`DAY1_REVIEW.md`).
**Learned:** Real 2026 provider rate cards contain important non-linear pricing mechanics that must be modeled explicitly: OpenAI's 272K input token cliff, Anthropic Haiku 5.5's 100K prompt-length 5× jump, DeepSeek's retirement of `deepseek-chat`/`deepseek-reasoner` in favor of `deepseek-v4-pro`/`deepseek-flash` with Peak/Off-Peak pricing and no separate Batch API, and Groq's rule that Batch API 50% discounts do not stack with prompt caching. Also caught Next.js 16's `cacheComponents: true` default and a duplicated `origin` remote URL early.
**Stuck on:** Several open-weight hosted rates (Groq Llama 4 Maverick/Scout), Mistral Small 4/Ministral 3B caching/batch flags, Gemini explicit cache storage fees, and task-specific benchmark placements (`Requires Human Review` in `MODEL_TIERS.md`) need resolution before locking deterministic tier rules. Three real customer discovery interviews (`CUSTOMER_CONVERSATIONS.md`) also still need to be scheduled.
**Tomorrow:** Reconcile `src/` directory layout, resolve cost-engine lever ordering and Meterline 20% discount base rules, install Zod + Vitest + React Testing Library, implement the deterministic cost engine with ≥5 unit tests (including non-double-counting proof), and begin customer discovery outreach.

## Day 2 — YYYY-MM-DD
**Hours worked:** TODO
**Shipped today:** TODO
**Learned:** TODO
**Stuck on:** TODO
**Tomorrow:** TODO

## Day 3 — YYYY-MM-DD
**Hours worked:** TODO
**Shipped today:** TODO
**Learned:** TODO
**Stuck on:** TODO
**Tomorrow:** TODO

## Day 4 — YYYY-MM-DD
**Hours worked:** TODO
**Shipped today:** TODO
**Learned:** TODO
**Stuck on:** TODO
**Tomorrow:** TODO

## Day 5 — YYYY-MM-DD
**Hours worked:** TODO
**Shipped today:** TODO
**Learned:** TODO
**Stuck on:** TODO
**Tomorrow:** TODO

## Day 6 — YYYY-MM-DD
**Hours worked:** TODO
**Shipped today:** TODO
**Learned:** TODO
**Stuck on:** TODO
**Tomorrow:** TODO
