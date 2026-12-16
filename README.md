# TokenWise — LLM Cost Optimizer

TokenWise is a free web application built for Meterline that helps engineering teams and founders analyze their LLM API workloads and discover deterministic monthly and annual savings across model downgrades, prompt caching, batch pricing, model routing, and Meterline committed capacity.

> **Project Status:** Development environment initialized (`Next.js` App Router, `TypeScript`, `Tailwind CSS`, `ESLint`). Core application features are planned in [DAY1_REQUIREMENTS.md](./DAY1_REQUIREMENTS.md) and [ARCHITECTURE_PLAN.md](./ARCHITECTURE_PLAN.md).

## Tech Stack

- **Framework:** Next.js (App Router) with `src/` directory and `@/*` import alias
- **Language:** TypeScript (strict mode)
- **Styling:** Tailwind CSS
- **Linting:** ESLint (`eslint-config-next`)
- **Planned Integrations:** Supabase PostgreSQL, Zod, Resend, Vitest, React Testing Library, Playwright, Vercel, GitHub Actions

## Local Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` and fill in values when backend/AI integrations are added:

```bash
cp .env.example .env.local
```

> **Security:** Never commit `.env.local` or real API keys. Never expose server secrets with a `NEXT_PUBLIC_` prefix.

### 3. Run the development server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. Health check endpoint: `GET /api/health`.

### 4. Verify lint, types, and production build

```bash
npm run lint
npm run typecheck
npm run build
npm run start
```

## Planned Project Structure

```text
src/
├── app/                 # App Router pages & layouts
│   └── api/             # Server-side Route Handlers (e.g. /api/health)
├── components/          # Shared UI components
├── features/            # Feature-scoped UI modules (intake, results)
├── services/            # Server-side integrations (email, rate-limit, spend-guard)
├── data/                # Official pricing catalogue & quality-tier matrix
├── lib/
│   ├── cost-engine/     # Deterministic cost & lever calculation modules
│   ├── intake/          # Plain-English LLM intake helpers
│   ├── schemas/         # Canonical Zod schemas
│   └── utils.ts         # Shared utilities
├── server/
│   └── db/              # Supabase PostgreSQL server access
└── types/               # Shared TypeScript definitions
tests/                   # Unit, component, and E2E test suites
```
