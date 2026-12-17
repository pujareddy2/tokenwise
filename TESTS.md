# Automated Testing

## Framework and commands

The project uses Vitest 2 with the Node test environment (`vitest.config.ts`). Tests run with `npm test` (`vitest run`). The suite uses local fixtures and mocked `fetch`/Supabase/Resend responses; it does not make live OpenAI, Supabase, or Resend requests and sends no email.

```bash
npm test
npm run lint
npm run typecheck
npm run build
```

## Current automated coverage

The latest recorded Day 5 Task 6 run contained **103 tests across 16 test files**. Coverage is organized around these areas:

| Area | Coverage |
| --- | --- |
| Cost engine and catalogue | Calculation stages, reconciliation/no double counting, validation and pricing exclusions, routing, caching, batch, Meterline, verified catalogue metadata and promotional-price expiry. |
| Workload form and results | Manual and extracted workloads, edits/missing fields/fallback, calculation submission, dashboard result display, stale-result invalidation, conditional messages, share availability, and empty/error states. |
| AI intake | Request/output schemas, provenance, missing values, provider/model consistency, strict output parsing, refusal, timeout, malformed response, and safety reservation/reconciliation. |
| Report API and server store | Workload validation, server calculation, persistence, failures, report ID, and request bounds. |
| Public report | UUID/not-found behavior, saved-result display, public serializer privacy allowlist, metadata, and Open Graph image behavior. |
| Lead API, store, email, and form | Input validation, report association, rate limiting, persistence and duplicate behavior, provider acceptance/failure, response privacy, and form submission feedback. |
| Journey regression | A mocked integration journey connects workload, intake/report behavior, results, public report, and lead-related UI/server behavior where represented by the test fixtures. |

Test files use the repository's `*.test.ts` and `*.test.tsx` conventions. The end-to-end-style journey is a mocked integration test, not a real-browser test.

## External service mocks

- OpenAI Responses API is stubbed at `fetch`; no API key or live call is needed.
- Supabase PostgREST and RPC calls are stubbed; tests do not query or mutate a live database.
- Resend requests are stubbed; tests do not send email.
- UI tests render components in the configured Node environment and mock network/browser-facing boundaries as needed.

## Limitations

There is no Playwright, browser runner, React Testing Library, or live integration environment configured in `package.json`. Consequently, the suite does not validate real browser clipboard permissions, visual layout across devices, actual provider connectivity, applied database migration state, email inbox delivery, or deployed metadata/social crawler behavior. Those checks require separate controlled environments; no such results are claimed by the automated suite.

The 103-test count and command outcomes are the latest implementation verification recorded before this documentation-only update. Re-run the commands above for the current checkout; this documentation change does not alter application behavior.
