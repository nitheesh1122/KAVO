# `services/jev/` — decision layer

**Status: not implemented.** This directory reserves the decision layer's place in the
tree. It contains no code yet; the skeleton lands in Phase A and the decisions D1–D6
land in Phases B–D (`docs/KAVO_SYSTEMS_DESIGN.md` §11).

Governing documents: `docs/KAVO_JEV_DECISION_PLAN.md` (internals) and
`docs/KAVO_SYSTEMS_DESIGN.md` §7 (summary). Where they conflict on engineering, the
systems design wins; amendments are recorded in `docs/DECISIONS.md`.

## Planned modules (from the spec — do not add others without a ledger entry)

| Module             | Responsibility                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `decisionLayer.ts` | The only public entry point; typed verbs (`mapColumns`, `categorizeRows`, `scoreBudgets`, `surfaceReminders`) |
| `questions.ts`     | Single catalog of every Jev question (D1–D6); wording changes bump `JEV_QUESTION_SET_VERSION`                 |
| `policy.ts`        | Tier C answer-handling policy only: confidence bands, user authority, retry, cache, batching                  |
| `client.ts`        | HTTP to TypeSafe `POST /v1/systemone`: timeout, backoff, fan-out                                              |
| `cache.ts`         | `jevcache` collection + in-memory LRU, keyed by `hash(model, questionSetVersion, canonical state)`            |
| `telemetry.ts`     | `jevdecisions` audit log: latency, usage, cost — `stateDigest` hash only, never raw content                   |
| `breaker.ts`       | `JEV_MONTHLY_BUDGET_USD` cost cap + consecutive-failure circuit                                               |

## Invariants

- This is the **only** code that may call the TypeSafe API.
- Outbound payloads carry descriptions, structural/derived labels and column headers only —
  never amounts, balances, notes, emails, names or ids (decision 14, §9.6).
- On failure: retry, then leave the decision unmade (`Other` + pending review, batch
  `degraded`). There is no rule-based fallback, and none may be added.
