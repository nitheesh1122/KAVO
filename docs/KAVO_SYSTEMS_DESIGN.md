# Kavo — Systems Design & Build Specification

> **Status: BUILD SPEC v1.0 — consolidated, decision-complete.** Source of truth for the Kavo v1 build.
> Companion documents: `docs/DECISIONS.md` (every decision + Jev evidence), `docs/KAVO_JEV_DECISION_PLAN.md` (decision-layer deep detail). Where they conflict, **this document wins for engineering; the decision ledger wins for provenance.**
> **For coding agents:** you should never need to make a judgment call while building v1. Everything is decided here. If you find a genuine gap, add it to `docs/DECISIONS.md` process — do not improvise silently.

---

## 0. Non-negotiables (read first)

1. **No hardcoded judgment.** Classification, scoring, matching, and yes/no about *meaning* go through the decision layer (`backend/src/services/jev/`). Keyword maps, alias tables, and severity thresholds are forbidden in code. CI enforces this (§12).
2. **Privacy contract:** only transaction **descriptions** and derived labels leave our server for Jev decisions — never amounts, notes, emails, or identities (§9.6). A test asserts this on every build (§12).
3. **Security and auth stay deterministic.** No external calls on the auth path (§9).
4. **No silent guesses, no silent drops.** Low confidence → review item, never a hidden fallback rule; unparsable rows → reported with reasons.
5. **Money is integer paise, UTC dates.** Never floats for money (§5).

---

## 1. Product summary & scope

**What it is:** a personal finance tracker for the Indian market. The user uploads a bank statement CSV; Kavo parses it, categorizes every transaction via the Jev decision layer, and shows income, expenses, balance, and spending patterns. Budgets and manual bill reminders follow.

**Positioning sentence (build against this):** *upload a statement, understand your money, in under a minute — without giving up your bank login.*

**Trust posture:** no bank login, no SMS reading, upload-only data entry; descriptions-only third-party processing with an explicit pre-upload notice; full account deletion.

### v1 in scope

| Area | Included |
|---|---|
| Auth | Register, login, rotating sessions, logout, minimal email password reset |
| Upload | CSV (≤5 MB), async processing with live status, upload history, mapping/date confirmation when uncertain, exact + near-duplicate protection |
| Categorization | Jev Choice over 13 categories + `Other`; review surface for low/medium confidence; corrections; "apply to similar" |
| Transactions | Cursor-paginated list, date/category/kind/review filters, inline edit (category, amount), delete |
| Dashboard | Net / income / expense / count, category breakdown, 6-month trend, deterministic insight strip |
| Budgets | Standing monthly limit per category; Jev severity labels |
| Reminders | Manual recurring flag + due date; Jev-based due-soon surfacing |
| Settings | Profile email (read-only), change password, privacy page, delete account |

### Explicitly out of v1 (do not build)

PDF parsing · multi-account · goals · exports (CSV/PDF) · automatic recurring detection · Jev-ranked insight feed · email verification · OAuth · forecasting · natural-language queries · dark mode · notifications.

**Success metrics (v1):** upload success ≥99% · categorization correction rate <5% after first month · review queue ≤10% of imported rows · zero silent data loss.

---

## 2. Architecture

### 2.1 Context

```
   ┌──────────┐        HTTPS         ┌─────────────────────┐
   │  User    │ ───────────────────► │  Kavo (this repo)   │
   │ browser  │ ◄─────────────────── │  React SPA + API    │
   └──────────┘                      └─────────┬───────────┘
                                               │ descriptions + derived labels only
                                               ▼
                                     ┌─────────────────────┐
                                     │ TypeSafe Jev API    │  POST /v1/systemone
                                     │ (System One model)  │  Choice / Score / Noul
                                     └─────────────────────┘
```

### 2.2 Containers & runtime

```
┌──────────────────────────── Vercel ─────────────────────────────┐
│  React SPA (Vite, TS)                                           │
│  Marketing · Auth · Onboarding · App shell                      │
└───────────────┬─────────────────────────────────────────────────┘
                │ /api/v1 (fetch, JSON, CSRF header, refresh cookie)
┌───────────────▼──────────────────────────── Render ─────────────┐
│  API — Express 4 + Mongoose (TS, single instance v1)            │
│                                                                 │
│  middleware: requestId·pino → helmet → cors → csrf →            │
│              rateLimit → authn → validate(zod) → handler → err  │
│                                                                 │
│  routes → controllers → services → models                      │
│  services: auth · upload · dedupe · categorize · review ·       │
│            stats · budgets · reminders · insights · jev/*       │
│                                                                 │
│  in-process: p-queue (upload jobs, retry jobs) + node-cron      │
└───────┬─────────────────────────────────────┬───────────────────┘
        │                                     │
┌───────▼─────────┐                  ┌────────▼──────────┐
│ MongoDB Atlas   │                  │ TypeSafe Jev API  │
│ 9 collections   │                  │ (external)        │
└─────────────────┘                  └───────────────────┘
```

### 2.3 Design principles

| # | Principle | Consequence |
|---|---|---|
| P1 | Three tiers: **A** structure (code) · **B** judgment (Jev) · **C** answer-policy (one file) | Every decision has exactly one home |
| P2 | Decisions are batched fan-outs; answers cached by state hash | Pennies per upload; repeat formats ≈ free |
| P3 | Uncertainty is a first-class product state | `reviewItems`, badges, `needs_confirmation` |
| P4 | Degrade visibly, never silently | Outage → retry queue → review item; banner in UI |
| P5 | Structural parsing is authoritative where unambiguous | Jev may override the sign-derived kind only at ≥0.9 |
| P6 | Nothing user-authoritative is ever auto-re-decided | Corrections win forever; "apply to similar" is explicit |

### 2.4 Runtime flows (sequence)

**A — Register / login / session**

```
Browser                    API                              Mongo
  │ POST /auth/register     │                                 │
  │────────────────────────►│ validate(zod) · bcrypt(12)      │
  │                         │───────────────────────────────► │ insert user
  │ ◄── 201 {userId} ───────│                                 │
  │ POST /auth/login        │                                 │
  │────────────────────────►│ verify · generic errors         │
  │ ◄── {access(15m)} + Set-Cookie refresh(30d, httpOnly) ────│ insert refreshToken(hash,family)
  │ … later: 401 → POST /auth/refresh (cookie) → rotate; if reused token ⇒ revoke family
```

**B — Upload → categorized transactions (happy path)**

```
POST /uploads ──► validate file → create batch(queued) → 202 {batchId}
queue job:
  parse (papaparse) ─► header fingerprint
    ├─ cache hit ⇒ reuse mapping ─────────────────────────────┐
    └─ miss ⇒ Jev D1 (Choice per field, descriptions only) ───┤
  if any field < 0.6  ⇒ batch = needs_confirmation — STOP (user confirms in UI)
  normalize rows (dates per confirmed format · paise ints)     │
  dedupe: exact hash (unique index) → skip & count             │
  Jev fan-out per 100-row chunk: D2 category · D3 merchant · D4 kind (description + structural label only)
  apply policy bands → transactions inserted (source/confidence)│
  low/medium confidence ⇒ reviewItems (category)                │
  near-duplicate suspicion ⇒ reviewItems (duplicate)            │
  batch = done {imported, duplicates, failed, reviewCount}      │
```

**C — Review resolution & "apply to similar"**

```
User taps a suggestion on a pending item (transactions list or review filter)
  → PATCH /transactions/:id {category} (user authority)
  → reviewItem.resolved {value, at}  → ledger row kept
  → optional: POST /transactions/:id/apply-similar
      → all transactions with same merchantKey are re-asked D2 with this correction as an example
      → diffs returned; user sees "updated N transactions"
```

**D — Budget status (one batched call)**

```
GET /budgets/status
  compute per category: spent (aggregation), limit, pct, days elapsed/remaining, 3-month history   [Tier A]
  → ONE Jev call: severity Score per budget + will_exceed Noul
  → labels + colors returned; cached by (pct bucket, day bucket) hash
```

**E — Reminders**

```
GET /reminders
  flagged transactions (isRecurringFlag) → distances, punctuality, already-posted check   [Tier A]
  → ONE Jev call per user per day: due_soon Noul + priority Score
  → dueSoon[] surfaced · all[] always available
```

**F — Delete account**

```
DELETE /me (+ CSRF) → revoke all refresh families → cascade delete users, batches,
transactions, reviewItems, budgets, tokens; jevCache/jevDecisions rows are anonymized
by userId removal (they contain no identity after that) → 204
```

---

## 3. Tech stack (all decided — see `DECISIONS.md`)

| Layer | Choice | Ref |
|---|---|---|
| Language | TypeScript 5 strict, everywhere | d12 |
| Repo | npm workspaces: `backend/` `frontend/` `shared/` | r12 (0.77) |
| Backend | Node 20 · Express 4 · Mongoose | d01 (1.00) |
| DB | MongoDB Atlas (M0 dev → M10 prod) | d08 |
| Validation | Zod schemas in `shared/` (single source of truth) | d12 |
| Auth | 15-min access JWT (memory) · rotating refresh (httpOnly cookie) · CSRF double-submit · bcryptjs(12) | r03 (0.98), d10, d11 |
| Queue/jobs | in-process `p-queue` + `node-cron` (single instance v1) | d02 (0.83) |
| CSV | papaparse | d01 |
| Frontend | React 18 · Vite · React Router · TanStack Query v5 · Tailwind v3 · Recharts | docs + d01/d08 |
| Forms | react-hook-form + zodResolver | d12 |
| Email | Provider interface; console transport in dev (reset flow only) | r4-composed |
| Observability | pino (JSON) + Sentry (both apps) | d09 (0.96) |
| Hosting | Render (API) · Vercel (SPA) · Atlas (DB) | d08 (0.82) |
| Testing | Vitest + supertest · Playwright · recorded-Jev fixtures | §12 |

---

## 4. Repository, structure & conventions

```
kavo/
├── docs/                          # this spec · DECISIONS.md · KAVO_JEV_DECISION_PLAN.md
├── AGENTS.md                      # rules for coding agents: no rules/no thresholds; add decisions via ledger
├── shared/                        # @kavo/shared — Zod schemas + inferred types + constants (categories, error codes)
│   └── src/{schemas,types,constants}/
├── backend/
│   ├── src/
│   │   ├── app.ts · server.ts
│   │   ├── config/                # env (zod-validated), db, logger, constants
│   │   ├── models/                # 9 Mongoose models (§5)
│   │   ├── routes/                # auth · me · uploads · transactions · review · dashboard · budgets · reminders
│   │   ├── controllers/
│   │   ├── services/
│   │   │   ├── auth.ts · upload.ts · dedupe.ts · categorize.ts · review.ts
│   │   │   ├── stats.ts · budgets.ts · reminders.ts · insights.ts · email.ts
│   │   │   └── jev/               # decisionLayer.ts · client.ts · questions.ts · policy.ts · cache.ts · telemetry.ts · breaker.ts
│   │   ├── middleware/            # requestId · authn · csrf · rateLimit · validate(zod) · error
│   │   └── jobs/                  # uploadQueue · retryPending · cron(cleanup, duplicateSweep)
│   └── tests/{unit,integration,eval,fixtures}/
├── frontend/
│   └── src/{app,pages,components,features,lib,styles}/
└── .github/workflows/ci.yml
```

**Backend conventions**
- Layers: `routes → controllers → services → models`. Controllers never touch Mongoose; services never touch `req/res`; **only `services/jev/` talks to TypeSafe**.
- Every request body/query validated by `shared/` Zod schemas; inferred types flow to the frontend via a tiny typed fetch client.
- Money: integer paise in fields named `*Minor`. Dates: `Date` at UTC midnight of the posted date.
- Error taxonomy: `AppError(code, httpStatus, message, details?)`; envelope below (§6); stable codes only.

**Frontend conventions**
- TanStack Query for all server state; URL holds filters; no client-side derived financial math beyond formatting.
- Currency: `Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'})`; amounts hidden when `prefs.hideAmounts`.

**Env vars**

| API | Web |
|---|---|
| `NODE_ENV · PORT · MONGODB_URI` | `VITE_API_URL` |
| `JWT_ACCESS_SECRET · JWT_REFRESH_SECRET · ACCESS_TTL=15m · REFRESH_TTL=30d` | `VITE_SENTRY_DSN` |
| `CSRF_SECRET · COOKIE_DOMAIN · CORS_ORIGIN` | |
| `TYPESAFE_API_KEY · TYPESAFE_MODEL=jev-latest · JEV_TIMEOUT_MS=8000 · JEV_MONTHLY_BUDGET_USD · JEV_QUESTION_SET_VERSION` | |
| `EMAIL_PROVIDER · EMAIL_API_KEY · EMAIL_FROM · APP_URL` | |
| `SENTRY_DSN · LOG_LEVEL · UPLOAD_MAX_MB=5` | |

---

## 5. Data model (MongoDB) — collections, indexes, TTLs

**Global conventions:** ObjectId PKs · `userId` on all user data, every query scoped by it · `createdAt/updatedAt` everywhere · money = signed integer paise (`expense < 0`) · `currency: 'INR'` fixed string persisted per row · UTC dates.

### 5.1 `users`
`email` (unique, lower) · `passwordHash` · `prefs { hideAmounts }` · `onboarding { completedAt? }` · `lastLoginAt` · timestamps.

### 5.2 `refreshtokens`
`userId`(idx) · `tokenHash` (unique) · `familyId`(idx) · `expiresAt` (**TTL**) · `revokedAt?` · `replacedBy?` · `userAgent?` · timestamps.
Reuse detection: a rotated token presented again ⇒ revoke the entire `familyId`.

### 5.3 `emailtokens` (reset only; verification deferred)
`userId` · `kind:'reset'` · `tokenHash` (unique) · `expiresAt` (**TTL 30m**) · `usedAt?`.

### 5.4 `uploadbatches`
`userId` · `filename` · `fileSize` · `status` (`queued|processing|needs_confirmation|done|failed`) · `failureCode?` · `columnMapping {}` · `mappingConfidence {}` · `dateFormat` (`DD/MM/YYYY|MM/DD/YYYY`, set at confirmation when ambiguous) · `counts {total,imported,duplicates,failed}` · `decisionStats {calls,cacheHits,costUsd,reviewCount,degraded}` · `startedAt/finishedAt`.
Sample: `{ status:'done', counts:{total:87,imported:85,duplicates:2,failed:0}, columnMapping:{date:'Txn Date',description:'Narration',amount:'Amount'} }`

### 5.5 `transactions`
| Field | Type | Notes |
|---|---|---|
| userId / batchId | ObjectId | refs |
| date | Date | UTC midnight, format proven at import |
| description | string | raw as parsed (never mutated) |
| merchantKey | string | normalized key from D3 (e.g. `swiggy`) |
| amountMinor | int | **signed paise**; +credit / −debit |
| currency | string | `'INR'` |
| kind | enum | `income\|expense\|transfer` (structural default; Jev override only ≥0.9) |
| category | string | one of 13 + `Other`; default `Other` |
| categorySource | enum | `jev\|user\|import` |
| categoryConfidence | number | 0–1 |
| reviewStatus | enum | `none\|pending\|resolved` (mirrors reviewItems for fast filtering) |
| dedupeHash | string | sha256(userId+date+amountMinor+normalized description) |
| isRecurringFlag / recurringDueDate | bool / Date? | manual reminders |
| timestamps | | |

**Indexes:** `{userId,date:-1}` · `{userId,category,date:-1}` · `{userId,reviewStatus}` · `{userId,merchantKey}` · `{userId,dedupeHash}` **unique** · `{userId,kind,date:-1}`.

### 5.6 `reviewitems` (decided: dedicated collection)
| Field | Type | Notes |
|---|---|---|
| userId | ObjectId | idx |
| type | enum | `category\|mapping\|duplicate` |
| transactionId? / batchId? | ObjectId | category→transaction; mapping→batch; duplicate→transaction |
| status | enum | `pending\|resolved\|dismissed` |
| confidence | number | triggering confidence |
| candidates | array | top-3 `{value, probability}` for category type |
| reason | string | machine code, e.g. `LOW_CONFIDENCE`, `DATE_AMBIGUOUS`, `NEAR_DUPLICATE` |
| resolution | object? | `{value, by:'user', at}` — `value` is the chosen category (category items) or `keep \| delete` (duplicate items); permanent audit trail |
| timestamps | | |

**Indexes:** `{userId,status,createdAt:-1}` · `{transactionId}` · `{batchId}`.

### 5.7 `budgets` (standing rule — decided 17)
`userId` · `category` · `limitMinor` (int) · `period:'monthly'` · `isActive` · timestamps. **Unique** `{userId,category}`. Month views are projections over transactions; no month rows, no overrides in v1.

### 5.8 `jevcache`
`hash` (unique) · `questionSetVersion` · `answers {}` · `usage {inputTokens,outputTokens,costUsd}` · `expiresAt` (**TTL 30d**).

### 5.9 `jevdecisions` (audit + telemetry)
`source` (`app|job`) · `questionIds[]` · `stateDigest` (hash — no raw financial content) · `answers {}` · `confidence` · `latencyMs` · `usage` · `createdAt` (**TTL 90d**).

*Reminders are a read model over `transactions.isRecurringFlag` — no collection. Insight strip is computed on read — no collection.*

---

## 6. API contracts (`/api/v1`)

**Envelope:** success `{ data, meta? }` · error `{ error: { code, message, details? } }`.
**Codes:** `AUTH_REQUIRED · INVALID_CREDENTIALS · EMAIL_TAKEN · TOKEN_INVALID · CSRF_FAILED · RATE_LIMITED · VALIDATION_FAILED · NOT_FOUND · UPLOAD_INVALID_TYPE · UPLOAD_TOO_LARGE · UPLOAD_PARSE_FAILED · MAPPING_REQUIRED · BUDGET_EXISTS · CATEGORY_UNKNOWN · JEV_DEGRADED · INTERNAL`.
**Pagination:** `?limit=20&cursor=` (cursor = `_id`+date of last row). **CSRF:** `X-CSRF-Token` required on all authenticated mutations; exempt: `login`, `register`, `forgot-password`, `reset-password`, `refresh`.

| Method & path | Request | Response |
|---|---|---|
| `POST /auth/register` | `{email, password}` | `201 {userId}` |
| `POST /auth/login` | `{email, password}` | `{accessToken, hasUploads}` + refresh cookie |
| `POST /auth/refresh` | (cookie) | `{accessToken}` + rotated cookie |
| `POST /auth/logout` | (cookie) | `204`, family revoked |
| `POST /auth/forgot-password` | `{email}` | `202` always (no enumeration) |
| `POST /auth/reset-password` | `{token, password}` | `204` |
| `GET /auth/me` | – | `{userId, email, prefs, onboarding}` |
| `POST /uploads` | multipart `file` | `202 {batchId, status}` |
| `GET /uploads` | `?cursor` | history rows |
| `GET /uploads/:id` | – | status + `columnMapping, mappingConfidence, dateFormat?, counts, decisionStats` |
| `POST /uploads/:id/mapping` | `{mapping, dateFormat?}` | resumes processing `202` |
| `GET /transactions` | `?from&to&category&kind&review=pending&q&cursor` | `{items[], nextCursor}` |
| `GET /transactions/:id` | – | full row incl. source/confidence |
| `PATCH /transactions/:id` | `{category?, amountMinor?, isRecurringFlag?, recurringDueDate?}` | updated row — user edits set `categorySource:'user'` and resolve the review item; reminder fields flag/unflag |
| `POST /transactions/:id/apply-similar` | – | `{affected}` — re-asks D2 for same `merchantKey` with the correction as an example |
| `DELETE /transactions/:id` | – | `204` |
| `GET /review` | `?status=pending&cursor` | review items with candidates |
| `POST /review/:id/resolve` | `{value}` | resolved item |
| `POST /review/:id/dismiss` | – | dismissed item |
| `GET /dashboard/summary` | `?from&to` | `{totalIncomeMinor,totalExpenseMinor,netMinor,count}` |
| `GET /dashboard/by-category` | `?from&to` | `[{category,totalMinor}]` |
| `GET /dashboard/trend` | `?months=6` | `[{month,year,incomeMinor,expenseMinor}]` |
| `GET /dashboard/insights` | `?period` | `[{kind,text,deltaPct}]` — deterministic strip |
| `GET /budgets` | – | rules |
| `POST /budgets` | `{category, limitMinor}` | `201` (409 `BUDGET_EXISTS`) |
| `PATCH /budgets/:id` · `DELETE /budgets/:id` | `{limitMinor?, isActive?}` | updated / `204` |
| `GET /budgets/status` | `?month&year` | per-budget `{spentMinor,pct,severity:{label,willExceed,confidence},stale}` |
| `GET /reminders` | – | `{dueSoon[], all[]}` |
| `GET /me/privacy` | – | exact description of external processing |
| `DELETE /me` | – (+CSRF) | `204` full cascade |
| `GET /healthz` | – | `{ok, db, jevBreaker}` |

---

## 7. Decision layer specification (summary; full detail in `KAVO_JEV_DECISION_PLAN.md`)

All questions live in `backend/src/services/jev/questions.ts`; all policy in `policy.ts`. **Amended by decision 14: no amounts are ever sent — D2/D4 receive the structural kind label instead of the number.**

| ID | Judgment | Primitive | State sent (privacy-safe) | Policy |
|---|---|---|---|---|
| D1 | CSV column mapping | Choice per canonical field | headers + 5 sample rows (**strings only**) | all ≥0.9 auto · 0.6–0.9 auto+review · <0.6 → `needs_confirmation` |
| D2 | Category | Choice (13 + Other) | description · structural kind label · merchantKey · up to 3 user corrections as examples | ≥0.85 assign · 0.6–0.85 assign+review · <0.6 Other+review |
| D3 | Merchant match | Choice (existing keys + `new`) | description + up to 20 keys | ≥0.8 attach; else create |
| D4 | Kind (ambiguous rows only) | Choice (income/expense/transfer) | description + structural label + debit/credit column presence | overrides structural only at ≥0.9 |
| D5 | Budget severity | Score(4) + Noul will-exceed | rounded pct + day counts + trend deltas (ratios only — amounts stay local) | label → color mapping in code |
| D6 | Reminder surfacing | Noul + Score | days-to-due, punctuality, paid-already flag (**no amounts**) | ≥0.6 surfaced; else under "All" |

**Policy bands** (single file): high ≥0.85 act · medium 0.6–0.85 act+flag · low <0.6 review; D1/D4 stricter (0.9). **User authority:** corrections win permanently; fed as examples. **Outage:** 3 retries/backoff → item written with `Other`+`pending review`, batch flagged `degraded`; retry job drains; **no rule fallback exists**. **Breaker:** `JEV_MONTHLY_BUDGET_USD` + failure counter → queues decisions, banners the UI. **Batching:** ≤100-row chunks; budgets/reminders one call per user per day/bucket.

---

## 8. Frontend specification

### 8.1 Route map

| Zone | Routes |
|---|---|
| Marketing | `/` (single scroll: one sentence, trust pitch, CTA) |
| Auth | `/login` · `/register` · `/forgot-password` · `/reset-password` |
| Onboarding (first-run) | `/onboarding/welcome` → `/onboarding/upload` → `/onboarding/confirm` → app |
| App shell (navy sidebar) | `/app/dashboard` · `/app/transactions` · `/app/uploads` · `/app/budgets` · `/app/reminders` · `/app/settings` · `/app/privacy` |

Guard: no session → marketing/auth; session without `onboarding.completedAt` → onboarding; else app. Login redirect: `hasUploads ? dashboard : onboarding`.

### 8.2 Screens & states (all required)

- **Dashboard** — loading: skeletons · empty: single upload CTA with explanation · populated: net headline (`₹`, green/red by sign), income/expense/count tiles, category breakdown (bar or pie), 6-month trend (line), **insight strip** (deterministic lines: "Food up 23% vs last month"), date-range control persisted per session.
- **Upload** — idle dropzone (`.csv ≤5 MB`) · uploading progress · processing (`queued→processing` polled) · **needs_confirmation**: editable mapping selects + date-format choice (`DD/MM` vs `MM/DD`, shown only when ambiguous) then resume · done (counts + "view transactions") · failed (reason + retry) · history table below.
- **Onboarding confirm** — "Here's what we found": few categorized rows ordered by *lowest* confidence first, each fixable inline; failure → clear error + retry.
- **Transactions** — filter bar (date, category, kind, **Needs review (n)** chip) · cursor "Load more" · rows: date · description · category badge with source dot (Jev/You) + pending marker · amount (green/red + ↑↓ icon, never color alone) · inline category edit, amount edit, delete (confirm) · empty-filter state with reset.
- **Budgets** — cards: limit, spent, progress bar (label text from D5 severity; color mapped in code: emerald/amber/coral), `will exceed` hint; add/edit/delete; categories without budgets are absent.
- **Reminders** — "Due soon" (D6-surfaced) + "All reminders"; flag/unflag from transaction row; due-date editor.
- **Settings** — email read-only, change password, privacy page (what leaves the server, in plain words), delete account (typed confirmation).
- **Global** — toast system, error boundary, 404, privacy notice modal before first upload (accept once, stored on user prefs).

### 8.3 Components & tokens

`ui/`: Button · Input · Select · Combobox · DateRangePicker · Modal · Drawer · ConfirmDialog · Toast · Badge · CategoryBadge (source dot) · Skeleton · EmptyState · ProgressBar · CurrencyText · PrivacyBlur.
`charts/`: CategoryBar · TrendLine · BreakdownPie (Recharts, responsive).
`domain/`: Sidebar · Topbar · UploadDropzone · MappingForm · BatchStatus · TransactionTable/Row/Filters · ReviewChip · BudgetCard · ReminderCard · InsightStrip.

**Palette** (decided): slate-navy `#1E293B` (sidebar, headings, primary) · emerald `#10B981` (income, success, CTAs) · coral `#EF4444` (expense, errors, over-budget) · light-slate `#F8FAFC` (bg) · ink `#111827` / gray `#6B7280` / border `#E5E7EB` · blue `#3B82F6` (links) · amber `#F59E0B` (warnings). Typography 14/16/20/28; radius 12 cards / 8 inputs; shadow-sm. **Color never sole signal** — icons/labels accompany. WCAG AA minimum.

---

## 9. Security architecture

### 9.1 Assets, actors, boundaries
Assets: financial records, credentials, session tokens, the TypeSafe key. Actors: user, anonymous attacker, malicious CSV, compromised dependency. Boundaries: browser↔API · API↔Mongo · API↔TypeSafe · CI↔secrets.

### 9.2 Threat table (STRIDE, controls)

| Threat | Vector | Control |
|---|---|---|
| Spoofing | credential stuffing | bcrypt(12) · generic auth errors · login 10/min/IP + progressive backoff · reset tokens single-use 30 min |
| Tampering | request forgery | CSRF double-submit token on all authenticated mutations · Zod validation everywhere · Mongoose strict schemas |
| Repudiation | disputed auto-decisions | `reviewitems.resolution` trail + `jevdecisions` audit (no PII) · corrections permanent |
| Information disclosure | data exfiltration, logs | HTTPS/HSTS · descriptions-only to TypeSafe (§9.6) · log redaction list (§10.3) · Atlas encryption at rest |
| Denial of service | upload floods, cost bombs | upload 10/hr/user · global 300/min/IP · 5 MB cap · row/col caps · Jev budget breaker |
| Elevation of privilege | cross-user access | every query `userId`-scoped from JWT; no `findById` without ownership check; object-id guessing yields 404 |
| Injection (NoSQL) | query objects from input | never pass raw input into queries; Zod strips unknown keys; `$`/`.` sanitized in strings used in filters |
| Upload-borne | malicious/pathological CSV | extension+MIME+`%PDF`-style magic check for CSV (text sniff) · 50k row / 64 col caps · papaparse errors localized · no CSV execution surface; future exports prefix `'` on `= + - @` |
| Supply chain | dependency compromise | lockfile committed · `npm audit` in CI · Dependabot · pinned versions |

### 9.3 AuthN/Z details
Access JWT 15 min in memory only (never localStorage) · refresh cookie `httpOnly · Secure · SameSite=Lax · path=/api/v1/auth` · rotation with reuse detection (family revocation) · logout revokes family server-side · password change revokes all families · reset tokens hashed at rest, single-use, 30-minute TTL · **password policy (deterministic):** ≥8 chars and ≤72 bytes (bcrypt limit), at least one letter and one digit, small common-password denylist rejected, specific inline strength errors · rate limits are deterministic (Tier A decision).

### 9.4 Upload pipeline hardening
`.csv` extension + non-empty + ≤5 MB + header row · UTF-8/UTF-16 sniff · parse in try/catch with per-row error capture (first 20 errors stored) · hard caps (50k rows, 64 cols, 2k chars/cell) · no file ever reaches disk (multer memory) · batch records the fingerprint, not raw file.

### 9.5 Data integrity guarantees
Unique `dedupeHash` per user (re-upload safe) · corrections are explicit and audited · budget math unit-tested against fixture months · date format proven or user-confirmed per file (never guessed silently) · all aggregations `$match {userId}` first.

### 9.6 Privacy & external processing (decision 14/15)
- **Sent to TypeSafe:** description strings, category names, derived labels (e.g. "likely expense"), structural column headers. **Never sent:** amounts, amounts' sign magnitude, notes, emails, names, user ids, batch data, balances.
- **Disclosure:** one-time plain-language notice before first upload + permanent `/app/privacy` page detailing exactly the above; wording lives in `shared/constants/privacy.ts` so UI and docs cannot drift.
- **Retention:** `jevcache` 30d TTL · `jevdecisions` 90d TTL with `stateDigest` (hash) not content · account deletion removes identity from all collections.
- **Rights:** delete account (cascade) in v1; data export planned post-v1 (noted, not built).

### 9.7 Infrastructure & operations
Atlas: least-privilege app user, IP allowlist, snapshots (daily, 7-day retention) · Render/Vercel env vars only, no secrets in repo or images · health endpoint monitored · DR target: RPO ≤24 h (snapshot), RTO ≤4 h (restore + redeploy) · incident runbook: rotate `JWT_*`, revoke families, rotate TypeSafe key, trip/reset Jev breaker, restore from snapshot, disclose breach per policy.

---

## 10. Systems design

### 10.1 Processing model
`p-queue` (concurrency 2): `uploadJob(batchId)` → parse/map/categorize/insert; `retryJob` drains pending decisions every 15 min; `node-cron`: cache cleanup (daily), duplicate sweep after each batch (event-driven), Jev telemetry rollup (daily). Single-instance v1 — documented constraint; Redis adapter is the scale-out path when a second instance appears.

### 10.2 Caching
| Cache | Key | TTL | Effect |
|---|---|---|---|
| Mapping | header fingerprint | 30d | repeat bank formats process free |
| Decision answers | hash(questionSetVersion + canonical state) | 30d | repeated merchants ≈ free |
| Budget severity | (pct bucket, day bucket) | 24h | ≤1 call/user/day |
| Reminders | userId + calendar day | 24h | ≤1 call/user/day |
| Dashboard aggregates | userId + range | 60s in-memory | snappy range switching |

### 10.3 Observability
pino fields: `requestId, userId, route, status, latencyMs` — **redacted:** `email, description, amountMinor, token, cookie, authorization` · Sentry both apps (user context = userId only) · decision metrics: calls, cache-hit rate, latency, cost, **correction rate** (the north-star quality KPI) · breaker state on `/healthz`.

### 10.4 Failure modes

| Failure | Behavior |
|---|---|
| TypeSafe down/slow | retries → pending review + `degraded` flag; banner; retry job; **never rules** |
| Mongo down | 503 from `/healthz`; jobs pause and retry; UI shows service status |
| Job crash mid-batch | batch stays `processing`; on boot, stale batches requeue (idempotent via dedupe hash) |
| Duplicate upload race | unique index wins; second insert counted as duplicate |
| Cost breaker trip | decisions queue; UI banner "categorization paused"; manual resume in runbook |

### 10.5 Cost model
TypeSafe ≈ pennies per statement (batching + cache; descriptions-only shrinks payloads) · Render/Vercel/Atlas free-to-cheap tiers for v1 · the only elastic cost is Jev — capped by the breaker, reported daily from `jevdecisions`.

---

## 11. Development plan (Kavo phases A–F, with decision-layer work woven in)

| Phase | Deliverables | Definition of Done |
|---|---|---|
| **A — Foundation** | Monorepo + TS + CI skeleton · `shared/` schemas · users/refresh/reset models · auth endpoints (register, login, refresh, logout, reset) · app shell + auth pages + privacy page stub · `services/jev/*` skeleton (client, policy, questions stubs, cache, telemetry, breaker) | Auth E2E green · hygiene CI check active · privacy payload test scaffolded |
| **B — Ingestion** | Upload endpoint + batch model · papaparse pipeline · D1 mapping + date confirmation flow · exact dedupe · D2/D3/D4 fan-out · reviewItems · upload UI + history + onboarding upload | 10 real bank CSVs import correctly · duplicates skipped · **no amounts in any outbound Jev payload** · needs_confirmation path exercised |
| **C — Core surface** | Transactions list/filters/inline edit/delete · review chip + resolution + apply-similar · dashboard endpoints + page + insight strip | Every §8.2 state implemented (not just happy paths) · reconciliation checks pass |
| **D — Budgets & reminders** | Standing budgets CRUD + status with D5 severity · manual flags + reminders with D6 surfacing | Severity labels/colors verified against eval fixtures · reminder drill fixtures pass |
| **E — Hardening** | Evals in CI (categorization, mapping, severity, reminders) · failure drills (Jev down, breaker, stale job) · rate limits/CSP/helmet · log-redaction audit · fuzzy-duplicate review items (watch decision) · account deletion cascade | Security checklist green · drills pass with zero fallback rules · correction-rate KPI emitted |
| **F — Deploy** | Atlas prod · Render + Vercel · envs/secrets · monitoring + uptime · backups + restore drill · runbook written | Production live with HTTPS · `/healthz` monitored · restore drill completed · ledger updated with any ops decisions |

---

## 12. Testing & evals

| Layer | What | Gate |
|---|---|---|
| Unit | money/paise, date normalization, dedupe hash, policy bands, breaker, insight math | ≥80% on logic modules |
| Integration | every endpoint via supertest incl. authz negatives + CSRF failures | 100% route coverage |
| E2E (Playwright) | register→login→upload→confirm→categorize→review→budget→reminder; mapping-confirmation path; reset flow | Critical flows green |
| Evals (recorded + live) | D2: 100 labeled Indian merchant descriptions → ≥90% accuracy · D1: 10 header variants · D5: 30 synthetic budgets with monotonicity (spend↑ ⇒ severity never improves) · D6: 20 reminder scenarios | Nightly in CI; regression blocks release |
| **Privacy regression** | Intercept outgoing Jev requests; assert only allow-listed fields (description, labels, headers); fail build on amount/email leakage | Always blocking |
| Decision hygiene | Grep gate: no keyword→category maps, no severity thresholds (80/100), no `categorizer` rule files in `backend/src` | Always blocking |
| Fixtures | `record:jev` script refreshes committed fixtures deliberately; CI never calls the live API except evals | – |

---

## 13. Risks, watch items, verification

**Watch items (from the ledger):** fuzzy near-duplicates (drop if noisy) · review queue volume >10% → sharpen D2 wording · description-only accuracy (revisit wording before payload) · insight strip stays deterministic.

**Residual risks:** cold-start categorization quality until corrections accumulate (review surface is the mitigation) · Indian bank format zoo (mapping confirmation is the mitigation; keep a growing CSV corpus in `docs/samples/`) · single-instance queue (documented; scale-out path exists).

**Verification checklist (build acceptance):**
1. Jev smoke: one `systemone` call → 200.
2. Hero path: sample CSV → batch `done` → provenance + confidences written → review items only from sub-band answers.
3. Failure path: invalid key → retry→review, `degraded=true`, **no** rules anywhere.
4. Privacy: automated payload test green; privacy page copy matches `privacy.ts`.
5. Budgets/reminders: eval fixtures match; colors map from labels.
6. Hygiene: grep gate green.
7. Cost: telemetry reports calls/cache/cost; breaker trips in a forced test.

## 14. Open authoring tasks (explicit — no hidden decisions)

These are the only creative drafting tasks left; everything else is already decided. Do them with Phase A/B and validate per §12.

| # | Task | Where | Done when |
|---|---|---|---|
| 1 | Draft the initial wording of questions D1–D6 (instructions + criteria) into `questions.ts` from the templates in §7 | Phase A | Evals (§12) meet thresholds; wording stays in one file and bumps `JEV_QUESTION_SET_VERSION` |
| 2 | Generate the sample CSV corpus: 8–10 synthetic statements across 3–4 bank layouts, 2 non-UTF-8 encodings, one ambiguous-date file, one duplicate-overlap pair | `docs/samples/` | Phase B DoD is executable without real bank data |
| 3 | Write `AGENTS.md` from §0 + §4 conventions | repo root | New sessions load the no-rules/no-thresholds rule automatically |
| 4 | Write the privacy notice + privacy page copy from `shared/constants/privacy.ts` | Phase A | Copy matches decision 14 exactly (descriptions only) and §9.6 |

Anything outside this table that feels undecided is a spec gap: record it in `docs/DECISIONS.md` and resolve it through Jev before coding around it.

---

*Decision-complete. Build in phase order; chapter-and-verse behind every choice is in `docs/DECISIONS.md` (raw Jev evidence archived in `.commandcode/backup-docs.zip`).*
