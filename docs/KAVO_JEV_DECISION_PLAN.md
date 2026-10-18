# Kavo — Jev Decision-Layer Conversion Plan

> **Status: APPROVED — 2026-09-27. No code exists yet;** this plan governs the *decision architecture* of the Kavo build (v1) and supersedes the decision parts of the earlier Finlens plan (§8 services / §9A). The agent gate + `jev decide` CLI from that plan (§9B/§9C) stay as-is.
>
> **Consolidated (2026-09-27):** this document's decision architecture is now embedded in the decision-complete build spec **`docs/KAVO_SYSTEMS_DESIGN.md`**; every resolved decision is recorded in **`docs/DECISIONS.md`** (raw API evidence archived in `.commandcode/backup-docs.zip`). One amendment to §2/§5 below: **amounts are never sent to Jev** (privacy decision 14) — D2/D4 receive the structural kind label instead.
>
> **Intent:** every judgment the system makes — classification, scoring, matching, any yes/no — is answered by **Jev (TypeSafe System One)**, not by hardcoded rules or thresholds. Only genuinely deterministic steps (parsing, structural logic with no ambiguity, security policy) remain code.
>
> **Confirmed decisions:** scope = Kavo v1 first, superset mapped later · Jev outage → retry queue → review (rule engine deleted entirely) · auth/security stays deterministic.

---

## 1. Governing principles

**Three tiers — every line of decision-related code belongs to exactly one:**

| Tier | What lives here | Rule |
|---|---|---|
| **A — Structure** (stays code) | Parsing, normalization, arithmetic, hashing, state machines, security policy, presentation mappings | Objective, no ambiguity, no judgment. If a reasonable person could argue two answers, it is **not** Tier A |
| **B — Judgment** (→ Jev) | Classify / score / match / yes-no about *meaning* | Must be asked as typed questions (Choice/Score/Noul). Only the decision layer calls Jev |
| **C — Answer-handling policy** (minimal, central) | How to act on Jev answers: confidence bands, user-override authority, retry/queue, cache, cost breaker | Not domain logic — the unavoidable glue TypeSafe itself prescribes ("your code encodes the risk tolerance"). All of it in **one file**, fully enumerated in §5 |

**Anti-patterns (explicitly forbidden):**
- No keyword/rule tables anywhere (the docs' `services/categorizer.js` is never built). CI check enforces this (§11).
- Never ask Jev to do arithmetic — code computes numbers, Jev judges meaning (TypeSafe: decompose; compose in code).
- Never put Jev on the auth/security path (confirmed decision) or inside a request-critical loop where a cache miss would block a user response (all product decisions run in jobs or are cached).
- Never silently guess: medium/low confidence produces a visible, fixable state (§5, §9), not a hidden fallback rule.

---

## 2. Decision inventory — Kavo v1 (primary scope)

**Ask them batched.** Per TypeSafe's Speculative Fan-Out pattern, one call carries many questions (all rows of a chunk + speculative ones); questions are evaluated in parallel and independently.

| ID | Decision (current hardcoded form) | Jev question | State sent | Consumer | Handling policy |
|---|---|---|---|---|---|
| **D1** | **Column mapping** — which CSV column is date / description / amount / debit / credit / balance (docs assume fixed columns) | `map_date, map_description, map_amount, map_debit, map_credit, map_balance` — Choice per field, options = headers + `none` | Header row + first 5 sample rows + a note that cells may contain delimiters | `csvParser` job, immediately after parse | ≥0.9 all fields → auto-process. 0.6–0.9 → auto-process + mapping visible on batch + review item "check mapping". <0.6 any field → batch status `needs_confirmation`; user confirms/overrides mapping in the upload page, then processing resumes |
| **D2** | **Transaction categorization** — keyword matching (Kavo §2.3: `"SWIGGY"→Food`) | `category` — Choice over the 13 default categories + `Other` | Raw description, signed amount, structural type guess, merchant key (if matched), **up to 3 recent corrections from this user** as examples, currency | `categorize` job step | ≥0.85 assign (`source: jev`). 0.6–0.85 assign + `reviewStatus: pending`. <0.6 → assign `Other` + `reviewStatus: pending` (still never dropped) |
| **D3** | **Merchant matching/normalization** — none today (raw description stored) | `merchant` — Choice: one of the user's existing merchant keys, or `new` | Raw description + up to 20 existing keys with example raw strings | `categorize` job step | ≥0.8 attach `merchantKey`; else create key from description; feeds D2 state, grouping, and future recurring detection |
| **D4** | **Transaction kind** — sign rule, `type ∈ {income, expense}` (Kavo §4.3) | `kind` — Choice: `income \| expense \| transfer` (fan-out: asked for every row, speculative) | Description, signed amount, mapping source (single signed col vs debit/credit pair), merchant key | `categorize` job step | Applied when structural parse is unambiguous **and** Jev ≥0.9 disagreement → Jev wins only at ≥0.9; otherwise structural value stands. Ambiguous parse → Jev decides. `transfer` added to the enum (§8) |
| **D5** | **Budget severity** — hardcoded 80%/100% color thresholds (Kavo §2.6) | `severity` — Score `[on_track, watch, close, over]` + companion Noul `will_exceed_before_month_end` | pct used, spent, limit, days elapsed vs remaining in month, 3-month history for that category, current run rate | `GET /api/budgets` (batched: **one call for all budgets**) | Label renders as progress-bar state (code maps label→color — presentation, Tier A). Score is re-evaluated when spend bucket changes (cache key, §6); confidence <0.6 → keep last cached label, mark stale |
| **D6** | **Reminder surfacing** — hardcoded look-ahead window for flagged recurring items (Kavo §2.7 says "upcoming", no logic defined) | `due_soon` — Noul "surface this reminder now?" + `priority` — Score | Due date distance, amount vs category budget, past payment punctuality, whether similar amounts already posted this month | `GET /api/reminders` (batched per user, cached per calendar day) | Noul ≥0.6 → surfaced; below → hidden but visible under "All reminders". Score orders the list (ordering is presentation; the judgment is "surface or not") |

*Kavo §2.5 ("spending patterns") is charts/aggregation — Tier A. §3.4 confirmation-screen sample selection: deterministic ordering of Jev confidences (Tier A), not a separate decision.*

---

## 3. Decision inventory — superset (Finlens M2–M7, same decision layer)

Mapped now so the layer's questions file and policy file are designed once; activated per milestone.

| ID | Decision | Jev question | Milestone |
|---|---|---|---|
| D7 | Fuzzy duplicate suspicion (same amount, ±2 days, similar description — exact-hash dupes stay Tier A) | Noul + Choice `duplicate_of` | M2 (optional) |
| D8 | Recurring/subscription detection (replaces Kavo's deferred auto-detection) | Noul "same series?" + Choice `cadence` over ambiguous groups only (clean cadence math stays Tier A) | M4 |
| D9 | Subscription price-change judgment | Noul "same subscription, new price?" | M4 |
| D10 | Insight candidate ranking + kind classification | Score "value to act on now" + Choice `insight_kind` | M3 |
| D11 | Unusual-transaction verification (code finds z-score candidates; Jev judges them) | Score 4 levels | M3 |
| D12 | Budget limit suggestion / spend-volatility | Score; code computes the suggested number | M4 |
| D13 | Goal pace feasibility ("on pace for deadline?") | Score | M4 |
| D14 | Assistant intent + arguments (prose stays with an LLM, decisions with Jev) | Choice `intent` + per-arg questions (dates, categories, periods) | M7 |
| D15 | Forecast sanity band (code forecasts; Jev flags implausible outputs) | Noul | M7 |

---

## 4. Tier A ledger — what stays deterministic (and why)

Deliverable: each item below is explicitly coded (no judgment), unit-tested, and immune to Jev outages.

| Area | Contents | Why deterministic |
|---|---|---|
| File & format validation | Extension/`.csv`, non-empty, size cap, header row present, encodings | Objective checks; Kavo §2.2 |
| CSV row parsing | papaparse, quoting/escaping, column extraction **once D1 answers**, row caps | Mechanical |
| Value normalization | Date format parsing, amount symbol/comma stripping, sign extraction, currency tag | Mechanical |
| Exact duplicate detection | Canonical-field hash (`userId+date+amount+normalized description`), unique index | Exact match — no ambiguity |
| Arithmetic & aggregation | Sums, net balance, per-category totals, monthly trends, pct = spent/limit, run rate | Math |
| Structural kind parse | Sign of single signed column; debit/credit column mapping | Mechanical; Jev only overrides at ≥0.9 (D4) |
| Status machines | UploadBatch lifecycle (`queued→processing→done\|failed`, + `needs_confirmation`), job retry/backoff | State logic |
| Query mechanics | Cursor pagination, sorting, filtering, index usage | Structural |
| **Security & auth** | Password strength, bcrypt compare, JWT verify/expiry, rate limiting, input validation | Confirmed decision: policy, not judgment; external dependency on the auth path is an availability risk |
| Presentation mappings | Jev label → color/icon/text key (e.g. `over`→coral), currency/date formatting, confidence-based sorting | Rendering of decisions, not decisions |
| Cache & plumbing | Hash keys, TTLs, batch chunking, retry queue mechanics, telemetry | Infrastructure |

**Considered and excluded from Jev (boundary record — revisit only if evidence demands):** "is this file a bank statement?" (D1's mapping decision already detects non-statements; a separate Noul adds friction for no gain) · onboarding sample selection (deterministic ordering of confidences) · parse-error explanation (error taxonomy → message map) · password strength (Tier A by decision). Each exclusion is documented in the plan of record so the boundary is auditable.

---

## 5. Tier C — answer-handling policy (the only thresholds left)

Lives in `backend/src/services/jev/policy.ts` (single file, per TypeSafe's review guidance), overridable per-decision, exhaustively:

| Policy | Default | Notes |
|---|---|---|
| Confidence bands (per decision, risk-scaled) | high ≥0.85 act · medium 0.6–0.85 act + flag · low <0.6 review/unset | D1 and D4 use stricter cutoffs (0.9); band numbers in the table above |
| User authority | **User corrections always win**, permanently, and are never auto-re-decided | Structural policy; corrections are stored and fed as examples into D2/D3 state (learning without a rule engine — resolves Kavo §8 open thread) |
| Re-ask triggers | Category list edit, question-set version bump, user taps "suggest again" | Bumps invalidate cache entries (key includes `questionSetVersion`) |
| Outage behavior (confirmed) | Retry with exponential backoff in the job (429/529/timeout; 3 attempts, ≤8s per call) → still failing: decision left **unmade** — item is written with `category: Other` + `reviewStatus: pending` (+ batch `decisionStats.degraded = true`), processed later by a retry job | **No rule engine exists anywhere.** Review queue is the safety net |
| Circuit breaker | `JEV_MONTHLY_BUDGET_USD` cap + consecutive-failure counter → opens breaker: new decisions only queued (not guessed), banner in batch/upload UI | Reset manual (runbook) or on month rollover |
| Caching | Answer cache keyed by `hash(model, questionSetVersion, canonical state)`; TTL 30d; mapping answers keyed by header-set fingerprint (uploads of same bank format are free) | Cache is a lookup, not a rule |
| Batching | One call per chunk (D2–D4 fan-out ≤100 rows), one call for all budgets (D5), one per user-day (D6) | Latency/cost control |

---

## 6. Architecture

```
Upload job                    API reads (budgets/reminders)
   │                                   │
   ▼                                   ▼
┌────────────────────────────────────────────────────────────┐
│  DecisionLayer (backend/src/services/jev/)                 │
│   decisionLayer.ts  ← the ONLY public entry (typed verbs:  │
│                       mapColumns, categorizeRows,          │
│                       scoreBudgets, surfaceReminders)      │
│   questions.ts      ← single questions catalog (all D#s)   │
│   policy.ts         ← §5 (bands, authority, retry, cache)  │
│   client.ts         ← HTTP, timeout, backoff, fan-out      │
│   cache.ts          ← Mongo jevCache + memory LRU          │
│   telemetry.ts      ← jevDecisions log (latency, cost)     │
│   breaker.ts        ← cost cap + failure circuit           │
└──────────────┬─────────────────────────────┬───────────────┘
               │                             │
       POST api.typesafe.ai/v1/systemone     │  Mongo (cache + telemetry + review state)
```

**Upload pipeline (rewritten around the layer):** validate (A) → parse (A) → **D1 map columns** (cache by header fingerprint) → normalize rows (A) → **D2/D3/D4 batched fan-out** → apply per §5 bands → bulk insert with `categorySource/categoryConfidence/reviewStatus` → batch `done` (or `needs_confirmation` if D1 low) → low/medium-confidence items appear in review.
**Budget & reminder reads:** compute math (A) → single batched decision call (cache-aware) → render labels/sort (A).
**Review flow:** user resolves an item → correction stored (authority, A) → fed into future D2 state; optional "re-suggest" re-asks Jev with the corrected example included.

**Module deltas vs Kavo §5.4:** `services/categorizer.js` (rule-based) is **deleted from the plan entirely**; `services/jev/*` + a job step replace it. No rule tables exist at any layer.

---

## 7. Data model deltas (vs Kavo §4)

| Collection | Change | Why |
|---|---|---|
| `transactions` | `+ categorySource: 'jev'\|'user'\|'import'` · `+ categoryConfidence: Number` · `+ reviewStatus: 'none'\|'pending'\|'resolved'` · `+ merchantKey: String` · `type` enum gains `transfer` | Provenance + review surface + D3/D4 |
| `uploadbatches` | `+ columnMapping: Object` · `+ mappingConfidence: Object` · `+ decisionStats: { calls, cacheHits, costUsd, reviewCount, degraded }` · status gains `needs_confirmation` | D1 state + observability |
| **new** `jevcache` | `hash` (unique) · `questionSetVersion` · `answers` (JSON) · `expiresAt` (TTL 30d) | Zero-rules cache |
| **new** `jevdecisions` | `source` · `questions[]` · `stateDigest` · `answers` · `confidence` · `latencyMs` · `usage` · TTL 90d | Audit + drift/correction-rate reporting |
| Indexes | `jevcache.hash` unique · `jevdecisions.createdAt` TTL · `transactions {userId, reviewStatus}` · `transactions {userId, merchantKey}` | Review queue + grouping |
| Open conflict | Kavo stores `amount` as Number (float); earlier approved plan says integer minor units | Flagged in §15; recommend integer cents |

---

## 8. API & UX deltas

**API (additions/changes to Kavo §5.3):**

| Endpoint | Change |
|---|---|
| `GET /api/review` · `POST /api/review/:id/resolve` | New — pending decisions; resolve sets category (+ learns example) or dismisses |
| `POST /api/uploads/:id/mapping` | New — confirm/override D1 mapping when `needs_confirmation` |
| `GET /api/uploads/:id` | `+ columnMapping, mappingConfidence, decisionStats` |
| `GET /api/transactions` | `+ ?review=pending` filter; items include `categorySource, categoryConfidence` |
| `GET /api/budgets` | Each budget gains `severity: { label, willExceed, confidence }` (label from D5) |
| `GET /api/reminders` | Returns `dueSoon[]` (D6-surfaced) + `all[]`; reason text from Jev's answer, not a threshold |

**UX (minimum additions to make the conversion honest):**
- Category badges show a source dot (Jev / You) + a subtle "review" affordance on pending items; filter chip **Needs review (n)** in the transactions bar.
- Review page: card per item — description, amount, top-3 Jev category guesses as one-tap buttons, "keep Other" — resolving is the learning event.
- Upload page: `needs_confirmation` state shows detected mapping in editable selects before processing continues; degraded batches show "some items queued for review".
- Budget bars: label text comes from Jev severity ("Over by $40" / "Close — 78% used" / "On track"), color mapping is code (Tier A).
- Onboarding confirm screen: the "Here's what we found" preview is ordered by Jev confidence (structural sort) — uncertain ones first, each fixable inline before the dashboard.

---

## 9. Testing, evals, and decision hygiene

| Layer | Approach |
|---|---|
| Unit | `DecisionLayer` verbs tested against **recorded Jev fixtures** (`npm run record:jev` regenerates them deliberately — never in CI). Policy bands, retry, breaker, cache keys unit-tested with fakes |
| Evals (per decision, gated in CI nightly) | D2: 100 labeled descriptions (incl. SWIGGY/ZOMATO/OLA-style) → accuracy ≥90%, publish confidence distribution · D1: 10 header variants → mapping accuracy · D5: 30 synthetic budgets with expected labels, monotonicity (spend ↑ ⇒ severity never improves) · D6: 20 reminder scenarios (incl. "due in 3 days but already paid") |
| Drift monitoring | Weekly report from `jevdecisions` + user-correction rate; correction-rate > target (e.g. 5% on D2) opens a review task to fix *questions*, not to add rules |
| Decision hygiene (CI) | Grep gate: fails if keyword→category maps, threshold numbers (80/100) for severity, or a `categorizer` rules file appear in `backend/src`. `AGENTS.md` rule: any new judgment must be added to `questions.ts` + `policy.ts`, never inline |
| Failure drills | Kill-switch test: unset key / force 500s → assert retry→review path, `degraded` flag, zero rule-engine fallback; breaker trip test |

---

## 10. Latency, cost, availability budgets

- **Latency:** the user-facing request path never calls Jev synchronously except cached reads (budgets/reminders ≤1 batched call, cached per day/bucket → miss paths add ~<1s, acceptable); uploads are async by design (Kavo §2.2).
- **Cost:** per upload ≈ 1 mapping call + ⌈rows/100⌉ fan-out calls; budget page ≤1/day/user (bucket cache); reminders ≤1/day/user; merchant-heavy repeat uploads hit the cache ≈ free. Estimate stays in pennies/month; the breaker (§5) is the hard ceiling.
- **Availability:** Jev down ⇒ queues + review queue (no stale rules), with visible states everywhere.

---

## 11. Milestone mapping

| Kavo phase | Conversion work landing there |
|---|---|
| A — Foundation | `services/jev/*` skeleton (client/telemetry/cache/breaker), `policy.ts` + `questions.ts` with D2–D4 stubs; env + runbook entries |
| B — Ingestion | **D1** in parser job; **D2/D3/D4** fan-out in categorize step; review fields written; `jevcache`/`jevdecisions` live; categorizer rules never built (hygiene check on) |
| C — Core surface | Review filter + review page + badge/source dots; onboarding preview ordering; transaction list shows confidence/provenance |
| D — Budgets & reminders | **D5** severity (one batched call, label→color mapping), **D6** due-soon surfacing + priority ordering |
| E — Hardening | Failure drills, evals in CI, drift report job, breaker test |
| F — Deploy | Prod key + budget cap, telemetry dashboard (cost/latency/correction rate) |
| Finlens M2–M7 | D7–D15 questions added to the same catalog/policy as each milestone lands |

---

## 12. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Jev latency/cost on large imports | Fan-out batching, chunk caps, cache by header fingerprint + state hash, breaker, async pipeline |
| Jev outage | Confirmed retry→review path; no rule backstop by design; visible degraded states |
| Accuracy below keyword baseline on Indian merchants | Labeled golden set gates the swap; corrections become in-context examples (improves over time, still no rules) |
| Nondeterminism vs tests | Recorded fixtures for unit tests; evals measure drift, not exact output |
| Policy layer quietly growing into the old ruleset | All bands in one file, §5 is the exhaustive list; hygiene grep + review rule |
| Review queue overload at low confidence | Conservative questions + user examples; onboard confirm screen absorbs first-run volume; measure queue size as a KPI |

---

## 13. Verification (plan → build acceptance)

1. **Smoke:** `POST /v1/systemone` with `TYPESAFE_API_KEY` → 200 (existing env key).
2. **Hero path:** upload a Kavo sample CSV → assert: D1 mapping logged, D2/D3/D4 answers logged with confidences, transactions written with provenance, review items only from sub-band answers, batch `done`.
3. **Failure path:** run the same upload with the key invalidated → assert retry→review, `degraded=true`, **no** rule-based categorization anywhere.
4. **Budget/reminder path:** seeded month → assert D5 labels match eval expectations and colors map from labels; D6 surfaces the "due in 3 days, unpaid" fixture and hides the "already paid" one.
5. **Hygiene:** CI grep gate green (no keyword maps, no severity thresholds in code).
6. **Cost:** telemetry shows calls/cache-hits/cost for the test batch; breaker trips when cap exceeded in a forced test.

---

## 14. Relationship to the earlier plan

- **Supersedes:** Finlens plan §9A (in-app Jev usage table — replaced by this decision inventory) and its categorization/insight/severity handling wherever the two differ; §8 service list now routes every judgment through the decision layer.
- **Unchanged:** §9B agent gate (Jev judges every *tool call* during development) and §9C `jev decide` CLI — which is also how the open items below get settled during implementation (Jev answers, logged to `docs/DECISIONS.md`).
- **`docs/KAVO_SYSTEMS_DESIGN.md` wins on product scope and engineering**; this plan wins on *decision-layer internals* (questions, policy, evals).

---

## 15. Open items (settle at implementation, via `jev decide` where judgment applies)

1. **Confidence band numbers** — defaults in §5 are starting points; calibrated against the first eval runs.
2. **`transfer` in the v1 enum** — recommended yes (§7); Kavo's original enum has only income/expense.
3. **Amount units** — Kavo uses float `Number`; earlier plan says integer cents. Recommend cents.
4. **D5 re-evaluation cadence** — bucket definition (spend changes by X%, or daily) to balance freshness vs calls.
5. **Cache TTL + question-set versioning** — 30d proposed; invalidation on category-list edits is fixed, TTL is tunable.

---

*Prepared in plan mode. No code has been written. Builds follow the consolidated spec (`docs/KAVO_SYSTEMS_DESIGN.md`): the Jev decision layer lands with Kavo Phase A/B, and every downstream milestone builds against `decisionLayer.ts`, never against a rules file.*
