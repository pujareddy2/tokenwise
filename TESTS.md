# TESTS.md — Automated Test Inventory

> **Status:** Initial inventory template. Automated tests have **not** been implemented or executed yet (`TODO`).  
> **Minimum Assignment Requirement:** At least **8 automated tests** total — **≥ 5 tests on the deterministic cost engine** (including **at least 1 test proving optimization levers are not double-counted**) and **≥ 2 tests on validating LLM output**.

---

## How to Run Tests

```bash
# TODO: Configure Vitest & React Testing Library scripts in package.json, then document exact commands:
# npm run test
# npm run test:e2e
```

---

## Planned Test Inventory

| Test ID | Category | File Name (`TODO`) | What It Covers | How to Run | Status |
|---|---|---|---|---|---|
| `T-01` | Cost Engine (1/5) | `tests/unit/cost-engine.test.ts` | Baseline monthly and annual cost calculation from official per-1M-token rates | `TODO` | `TODO` |
| `T-02` | Cost Engine (2/5) | `tests/unit/cost-engine.test.ts` | Model downgrade selection honoring `qualityRequirement` (`must_stay_frontier` vs `good_enough` vs `cheapest_that_works`) | `TODO` | `TODO` |
| `T-03` | Cost Engine (3/5) | `tests/unit/cost-engine.test.ts` | Prompt caching and batch pricing math (including unsupported provider cases returning `$0` savings) | `TODO` | `TODO` |
| `T-04` | Cost Engine (4/5) — **No Double-Counting** | `tests/unit/cost-engine.test.ts` | Proves sequential lever waterfall prevents double-counting (e.g., caching applies to downgraded/routed model, sum of lever deltas equals `baseline - optimised`) | `TODO` | `TODO` |
| `T-05` | Cost Engine (5/5) | `tests/unit/cost-engine.test.ts` | Model routing split, Meterline 20% committed capacity math, and `>$1,000` / `<$50` threshold flags | `TODO` | `TODO` |
| `T-06` | LLM Output Validation (1/2) | `tests/unit/intake-schema.test.ts` | Valid structured LLM JSON output passes Zod schema and preserves `inferredFields` annotations | `TODO` | `TODO` |
| `T-07` | LLM Output Validation (2/2) | `tests/unit/intake-schema.test.ts` | Malformed JSON, negative/zero tokens, unknown model IDs, or out-of-range percentages fail Zod validation and trigger manual fallback | `TODO` | `TODO` |
| `T-08` | Security / PII Isolation | `tests/unit/report-sanitization.test.ts` | Public report DTO serializer omits `email` and `companyName` completely | `TODO` | `TODO` |
| `T-09` | UI / Component (Optional+) | `tests/components/workload-form.test.tsx` | Multi-line form editing, `localStorage` persistence, and `"Inferred"` field review badges | `TODO` | `TODO` |
| `T-10` | UI / Thresholds (Optional+) | `tests/components/results-thresholds.test.tsx` | Renders Meterline CTA for `>$1,000/mo` savings and honest price-drop signup for `<$50/mo` | `TODO` | `TODO` |

---

## Latest Verification Result

- `TODO: Record actual test runner output and CI run link only after tests are implemented and executed.`
