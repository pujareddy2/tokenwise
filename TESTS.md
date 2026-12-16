# TESTS.md - Automated Test Inventory

> **Status:** Day 4 automated tests are implemented and executed. The suite contains 48 passing tests across the deterministic cost engine, intake schemas/provider handling, workload-form integration, intake route, and Supabase safety boundaries. OpenAI and Supabase interactions are mocked; no live integration test was run.
> **Minimum Assignment Requirement:** At least **8 automated tests** total - **at least 5 tests on the deterministic cost engine** (including **at least 1 test proving optimization levers are not double-counted**) and **at least 2 tests on validating LLM output**. The current suite exceeds this minimum.

---

## How to Run Tests

```bash
npm.cmd test
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
```

---

## Test Inventory

| Test ID | Category | File Name | What It Covers | How to Run | Status |
|---|---|---|---|---|---|
| `T-01` | Cost Engine | `src/lib/cost-engine/index.test.ts` | Baseline, downgrade, routing, caching, batch, Meterline, validation, missing pricing, and reconciliation behavior | `npm.cmd test` | **Pass** (13 tests) |
| `T-02` | Cost Engine - **No Double-Counting** | `src/lib/cost-engine/index.test.ts` | Sequential lever waterfall and reconciliation prove total savings equal current minus optimized cost | `npm.cmd test` | **Pass** |
| `T-03` | Intake Schema | `src/lib/intake.test.ts` | Request bounds, valid structured output, provenance, missing values, model relationships, and invalid output rejection | `npm.cmd test` | **Pass** (11 tests) |
| `T-04` | OpenAI Provider Handling | `src/lib/intake.test.ts` | Full-request input bound, 800-token output bound, timeout through body parsing, refusal detection, and malformed response handling | `npm.cmd test` | **Pass** |
| `T-05` | Intake Route | `src/app/api/intake/route.test.ts` | Mocked successful extraction, actual-usage reconciliation, invalid output, timeout, refusal, provider errors, missing API key, rate limits, daily cap, reservation failure, and failed reconciliation | `npm.cmd test` | **Pass** (6 tests) |
| `T-06` | Workload Form Integration | `src/components/WorkloadForm.test.ts` | Validated extraction population, editable values, missing-field preservation, invalid extraction rejection, and manual fallback error handling | `npm.cmd test` | **Pass** (5 tests) |
| `T-07` | Supabase Safety Boundary | `src/server/intake/safety.test.ts` | Hashed IPs, authenticated RPC URLs/payloads, missing configuration, network/RPC failures, rate limiting, daily-cap denial, and reconciliation behavior | `npm.cmd test` | **Pass** (13 tests) |
| `T-08` | Verification | Repository-wide | Lint, TypeScript checking, and production build | Separate commands below | **Pass** |

---

## Latest Verification Result

- `npm.cmd test` - **Pass**: 5 test files, 48 tests passed.
- `npm.cmd run lint` - **Pass**.
- `npm.cmd run typecheck` - **Pass**.
- `npm.cmd run build` - **Pass**.
- External OpenAI and Supabase interactions were mocked. These results do not claim live provider or database connectivity.
- The workload form currently saves locally and is not yet connected to the deterministic cost engine.
