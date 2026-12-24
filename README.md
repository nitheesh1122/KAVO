# Kavo

Personal finance tracker for the Indian market: _upload a statement, understand your money,
in under a minute — without giving up your bank login._

> **Status: Phase A (foundation) complete.** Auth (register, login, rotating refresh sessions,
> logout, password reset), the app shell, auth pages, the privacy page and the Jev decision-layer
> skeleton are implemented. Statement upload (Phase B) is next. The build proceeds in the phases of [`docs/KAVO_SYSTEMS_DESIGN.md`](docs/KAVO_SYSTEMS_DESIGN.md) §11.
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

- **Node.js 24 LTS (24.15 or later 24.x)**. CI runs the latest Node 24 via `.nvmrc`; see
  `docs/DECISIONS.md` R1 for why. Other Node majors are not verified for this project.
- npm 11+ (ships with Node 24).

## Setup

```sh
npm ci                            # install exactly what package-lock.json records
cp backend/.env.example backend/.env       # optional today; placeholders only
cp frontend/.env.example frontend/.env     # optional today; placeholders only
npx playwright install chromium   # only needed for E2E tests
```

Running the API locally needs MongoDB (`MONGODB_URI`) and real values for the secrets in
`backend/.env`. Generate each one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`;
they must all differ. Reset emails print to the API console in development.

Tests need no database or secrets: integration tests and the E2E API start an in-memory MongoDB
(`mongodb-memory-server`), which downloads a MongoDB binary on first run.

## Commands (run from the repository root)

| Command                              | What it does                                                             |
| ------------------------------------ | ------------------------------------------------------------------------ |
| `npm run dev:backend`                | Build `shared`, then run the API with reload (`http://localhost:4000`)   |
| `npm run dev:frontend`               | Build `shared`, then run Vite (`http://localhost:5173`)                  |
| `npm run build`                      | Build `shared`, `backend` and `frontend`                                 |
| `npm run typecheck`                  | Strict type-check every workspace                                        |
| `npm run lint`                       | ESLint across the monorepo                                               |
| `npm run format`                     | Format with Prettier (`format:check` to verify only)                     |
| `npm test`                           | Vitest (shared, backend, frontend) + hygiene-gate self-tests             |
| `npm run test:e2e`                   | Playwright E2E: production frontend build + test API on in-memory Mongo  |
| `npm run check:hygiene`              | Fail on hardcoded judgment (keyword maps, 80/100 thresholds)             |
| `npm run test:eval -w @kavo/backend` | Jev accuracy evals (D1, D2, D5, D6); live checks need `TYPESAFE_API_KEY` |

### Jev evals

`backend/tests/eval/` holds the accuracy fixtures: 100 labelled Indian descriptions (D2, target
≥90%), 10 header layouts (D1), 30 budgets (D5, including monotonicity) and 20 reminder scenarios
(D6). Without a key only the fixture and privacy checks run. The **Jev evals** workflow runs them
nightly; add the `TYPESAFE_API_KEY` repository secret (and optionally a `TYPESAFE_MODEL` variable)
to measure live accuracy.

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

Installed:

| Package                                                                    | Purpose                                       |
| -------------------------------------------------------------------------- | --------------------------------------------- |
| `zod`                                                                      | Shared schemas; backend env validation        |
| `express`                                                                  | API framework (v4)                            |
| `mongoose`                                                                 | MongoDB models                                |
| `bcryptjs`, `jose`                                                         | Password hashing (cost 12); access JWTs       |
| `cookie-parser`, `cors`, `helmet`, `express-rate-limit`                    | Session cookies, CORS, headers, rate limits   |
| `pino`                                                                     | Structured, redacted logs                     |
| `react-hook-form`, `@hookform/resolvers`                                   | Forms validated with the shared Zod schemas   |
| `mongodb-memory-server`                                                    | In-memory MongoDB for tests and E2E           |
| `react`, `react-dom` (18), `react-router` (7), `@tanstack/react-query` (5) | SPA, routing, server state                    |
| `tailwindcss` (3), `postcss`, `autoprefixer`                               | Styling                                       |
| `typescript` (5), `tsx`                                                    | Type-checking/compilation; backend dev runner |
| `vite`, `@vitejs/plugin-react`                                             | Frontend dev server and build                 |
| `vitest`, `supertest`, `jsdom`, `@testing-library/*`                       | Unit/integration tests                        |
| `@playwright/test`                                                         | E2E tests                                     |
| `eslint`, `typescript-eslint`, React hooks/refresh plugins, `prettier`     | Linting and formatting                        |

Approved but intentionally **not installed yet**: `@sentry/*` (needs a DSN; with observability
hardening), `papaparse`, `multer`, `p-queue`, `node-cron` (Phase B), `recharts` (Phase C).

All versions are pinned exactly; `package-lock.json` is committed and CI installs with `npm ci`.

### Dependency notes

- **`overrides.vite`** in the root `package.json` forces the single Vite 7 version across the
  tree. Without it, npm resolves Vitest's `vite` peer range to Vite 8, whose optional devtools
  peers send npm's resolver into a crash (`Cannot read properties of null (reading 'edgesOut')`).
- **Audit status (2026-12-23):** `npm audit` reports no advisories, including dev
  dependencies (Vite 7.3.8, ESLint 10.17, `mongodb-memory-server` 12). CI blocks on high
  advisories in runtime dependencies and on critical ones anywhere, and reports other
  dev-dependency advisories as warnings. Tailwind CSS v3's build-time packages have had
  DoS/ReDoS-class advisories with no v3 fix before; if they return, moving to Tailwind v4
  changes the approved stack and needs a `docs/DECISIONS.md` entry first.
- **Test MongoDB version:** `backend/package.json` pins the `mongodb-memory-server` binary to
  MongoDB 8.2.6 (`config.mongodbMemoryServer.version`), so upgrading the package doesn't change
  the server tests run against or trigger a new download.
