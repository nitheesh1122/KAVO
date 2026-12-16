# `services/jev/` — decision layer

**Status: Phase A skeleton.** The shared plumbing is in place and tested: config, client
(timeouts, retries), outbound privacy guard, answer cache, telemetry, circuit breaker and the
`decide()` pipeline. D2–D4 questions have first-draft wording. Nothing calls the layer yet; the
typed verbs and D1–D6 land in Phases B–D (`docs/KAVO_SYSTEMS_DESIGN.md` §11). Open gaps that
block Phase B are recorded in `docs/DECISIONS.md` (A1, A7, A8).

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
| `privacy.ts`       | Allow-list guard run on every outbound state before it is sent (decision 14)                                  |
| `config.ts`        | Reads the TypeSafe/Jev env vars — the only module that does                                                   |
| `types.ts`         | System One wire types                                                                                         |

## Invariants

- This is the **only** code that may call the TypeSafe API.
- Outbound payloads carry descriptions, structural/derived labels and column headers only —
  never amounts, balances, notes, emails, names or ids (decision 14, §9.6).
- On failure: retry, then leave the decision unmade (`Other` + pending review, batch
  `degraded`). There is no rule-based fallback, and none may be added.
