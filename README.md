# Kavo

Personal finance tracker for the Indian market: _upload a statement, understand your money,
in under a minute — without giving up your bank login._

> **Status: repository foundation only.** No product features are implemented yet. The build
> proceeds in the phases of [`docs/KAVO_SYSTEMS_DESIGN.md`](docs/KAVO_SYSTEMS_DESIGN.md) §11.
> Contributors and coding agents must follow [`AGENTS.md`](AGENTS.md).

## Specifications

| Document                                                           | Role                                         |
| ------------------------------------------------------------------ | -------------------------------------------- |
| [`docs/KAVO_SYSTEMS_DESIGN.md`](docs/KAVO_SYSTEMS_DESIGN.md)       | Build spec — source of truth for engineering |
| [`docs/DECISIONS.md`](docs/DECISIONS.md)                           | Decision ledger and provenance               |
| [`docs/KAVO_JEV_DECISION_PLAN.md`](docs/KAVO_JEV_DECISION_PLAN.md) | Decision-layer (Jev) internals               |

## Repository layout

```
docs/                 approved specifications
AGENTS.md             mandatory rules for coding agents
shared/               @kavo/shared — Zod schemas, inferred types, constants
backend/              @kavo/backend — Express 4 API
  src/{config,models,routes,controllers,services,services/jev,middleware,jobs}
  tests/{unit,integration,eval,fixtures}
frontend/             @kavo/frontend — React 18 + Vite SPA
  src/{app,pages,components,features,lib,styles}
  tests/  e2e/
scripts/              repo tooling (decision-hygiene gate)
.github/workflows/    CI
```

## Requirements

- **Node.js 20.19 or later 20.x** (CI runs the latest Node 20 via `.nvmrc`). Vite 7, ESLint 10
  and jsdom 29 require ≥ 20.19. Other Node majors are not verified for this project.
- npm 10+ (ships with Node 20).

## Setup

```sh
npm ci                            # install exactly what package-lock.json records
cp backend/.env.example backend/.env       # optional today; placeholders only
cp frontend/.env.example frontend/.env     # optional today; placeholders only
npx playwright install chromium   # only needed for E2E tests
```

No database, TypeSafe key or other secret is needed to build or test the current scaffold.

## Commands (run from the repository root)

| Command                 | What it does                                                           |
| ----------------------- | ---------------------------------------------------------------------- |
| `npm run dev:backend`   | Build `shared`, then run the API with reload (`http://localhost:4000`) |
| `npm run dev:frontend`  | Build `shared`, then run Vite (`http://localhost:5173`)                |
| `npm run build`         | Build `shared`, `backend` and `frontend`                               |
| `npm run typecheck`     | Strict type-check every workspace                                      |
| `npm run lint`          | ESLint across the monorepo                                             |
| `npm run format`        | Format with Prettier (`format:check` to verify only)                   |
| `npm test`              | Vitest (shared, backend, frontend) + hygiene-gate self-tests           |
| `npm run test:e2e`      | Playwright smoke tests against a production build of the frontend      |
| `npm run check:hygiene` | Fail on hardcoded judgment (keyword maps, 80/100 thresholds)           |

`shared` is consumed through its built output (`shared/dist`), so the root scripts build it
first. If you run a single workspace script directly, run `npm run build:shared` beforehand.

## Environment variables

Templates with placeholders only: [`backend/.env.example`](backend/.env.example) and
[`frontend/.env.example`](frontend/.env.example). Full list: systems design §4.

| Variable                                                                                                     | Used by                    | Read today |
| ------------------------------------------------------------------------------------------------------------ | -------------------------- | ---------- |
| `NODE_ENV`, `PORT` (default `4000`)                                                                          | API                        | yes        |
| `MONGODB_URI`                                                                                                | API                        | Phase A    |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TTL`, `REFRESH_TTL`                                       | API                        | Phase A    |
| `CSRF_SECRET`, `COOKIE_DOMAIN`, `CORS_ORIGIN`                                                                | API                        | Phase A    |
| `TYPESAFE_API_KEY`, `TYPESAFE_MODEL`, `JEV_TIMEOUT_MS`, `JEV_MONTHLY_BUDGET_USD`, `JEV_QUESTION_SET_VERSION` | API (`services/jev/` only) | Phase A/B  |
| `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM`, `APP_URL`                                                   | API                        | Phase A    |
| `SENTRY_DSN`, `LOG_LEVEL`, `UPLOAD_MAX_MB`                                                                   | API                        | Phase A–E  |
| `VITE_API_URL`, `VITE_SENTRY_DSN`                                                                            | Web (public)               | Phase A    |

Never commit real values. `.env` files are git-ignored.

## Dependencies

Installed now — only what the scaffold uses:

| Package                                                                    | Purpose                                       |
| -------------------------------------------------------------------------- | --------------------------------------------- |
| `zod`                                                                      | Shared schemas; backend env validation        |
| `express`                                                                  | API framework (v4)                            |
| `react`, `react-dom` (18), `react-router` (7), `@tanstack/react-query` (5) | SPA, routing, server state                    |
| `tailwindcss` (3), `postcss`, `autoprefixer`                               | Styling                                       |
| `typescript` (5), `tsx`                                                    | Type-checking/compilation; backend dev runner |
| `vite`, `@vitejs/plugin-react`                                             | Frontend dev server and build                 |
| `vitest`, `supertest`, `jsdom`, `@testing-library/*`                       | Unit/integration tests                        |
| `@playwright/test`                                                         | E2E tests                                     |
| `eslint`, `typescript-eslint`, React hooks/refresh plugins, `prettier`     | Linting and formatting                        |

Approved but intentionally **not installed yet** — each is added with the phase that first
uses it: `mongoose`, `bcryptjs`, JWT/cookie/CSRF/helmet/cors/rate-limit middleware, `pino`,
`@sentry/*` (Phase A); `papaparse`, `multer`, `p-queue`, `node-cron` (Phase B);
`react-hook-form` + `@hookform/resolvers` (Phase A forms); `recharts` (Phase C dashboard).

All versions are pinned exactly; `package-lock.json` is committed and CI installs with `npm ci`.

### Dependency notes

- **`overrides.vite`** in the root `package.json` forces the single Vite 7 version across the
  tree. Without it, npm resolves Vitest's `vite` peer range to Vite 8, whose optional devtools
  peers send npm's resolver into a crash (`Cannot read properties of null (reading 'edgesOut')`).
- **Known audit findings:** Tailwind CSS v3 depends on `braces`, `micromatch`, `chokidar`,
  `fast-glob`, `postcss-nested` and `postcss-selector-parser` versions with open advisories
  (DoS/ReDoS class), and no Tailwind v3 release resolves them. They are build-time
  dev dependencies only and never ship in the API or the browser bundle. CI blocks on high
  advisories in runtime dependencies (`npm audit --omit=dev`) and reports the full audit
  without blocking. Moving to Tailwind v4 would clear them but changes the approved stack, so
  it needs a `docs/DECISIONS.md` entry first.
