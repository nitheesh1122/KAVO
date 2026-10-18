# AGENTS.md — mandatory rules for coding agents

These rules apply to every change in this repository, by any human or AI agent.
They are not suggestions. If a task appears to require breaking one, stop and raise it.

## Sources of truth

| Document                         | Governs                                                              |
| -------------------------------- | -------------------------------------------------------------------- |
| `docs/KAVO_SYSTEMS_DESIGN.md`    | Engineering and product scope — **wins on any engineering conflict** |
| `docs/DECISIONS.md`              | Provenance of every decision; supersedes older conflicting documents |
| `docs/KAVO_JEV_DECISION_PLAN.md` | Decision-layer internals (questions, policy, evals)                  |

Read the relevant sections before changing code. Build in the phase order of
`KAVO_SYSTEMS_DESIGN.md` §11.

## Mandatory rules

1. **No hardcoded judgment.** Never introduce keyword-to-category maps, alias-based
   judgment rules or hardcoded budget severity thresholds. (CI: `npm run check:hygiene`.)
2. **Judgment lives in Jev.** Every judgment about meaning (classify, score, match,
   yes/no) belongs in `backend/src/services/jev/` — questions in `questions.ts`, answer
   handling in `policy.ts`, never inline. Deterministic parsing, arithmetic, security and
   state management remain code (Tier A).
3. **Only the Jev service layer may communicate with the TypeSafe API.** No other module
   imports its client or calls its URL.
4. **Privacy contract.** Never send transaction amounts, balances, identities, emails or
   notes to TypeSafe. Only the approved descriptions, structural labels, derived labels and
   permitted headers may be sent (decision 14, §9.6).
5. **Money is signed integer paise** (`*Minor` fields; credit > 0, debit < 0). Never
   floating-point monetary values. Dates are `Date` at UTC midnight.
6. **Validate request data with shared Zod schemas** from `@kavo/shared`.
7. **Scope every user-data query to the authenticated user's identity** (`userId` from the
   JWT). No `findById` without an ownership check; a foreign id yields 404.
8. **Never put access tokens in localStorage.** Access JWT lives in memory; follow the
   approved rotating httpOnly refresh-cookie and CSRF double-submit design (§9.3).
9. **Never silently guess, discard financial records or substitute a rules engine when Jev
   fails.** Low confidence → review item; outage → retry → `Other` + pending review +
   `degraded`; unparsable rows → reported with reasons.
10. **Preserve the approved product scope.** Features explicitly excluded from v1 (§1) must
    not be implemented.
11. **Resolve genuine specification gaps explicitly through `docs/DECISIONS.md`;** do not
    improvise silently.
12. **Add automated tests** for implemented behavior and for every security-sensitive change.

## Engineering conventions (§4)

- Monorepo: npm workspaces `shared/` (`@kavo/shared`), `backend/`, `frontend/`. TypeScript 5,
  strict, everywhere.
- Backend layers: `routes → controllers → services → models`. Controllers never touch
  Mongoose; services never touch `req`/`res`.
- Errors: throw `AppError(code, httpStatus, message, details?)` with a stable code from
  `ERROR_CODES`; responses use the envelope `{ data, meta? }` / `{ error: { code, message, details? } }`.
- Security and auth are deterministic — no external calls on the auth path.
- Frontend: TanStack Query for all server state; filters live in the URL; no client-side
  financial math beyond formatting; currency via `Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })`.
  Colour is never the sole signal.
- Logs never contain `email, description, amountMinor, token, cookie, authorization`.
- Never commit secrets. Only `.env.example` files with placeholders are tracked.

## Before you finish a change

```sh
npm run format:check && npm run lint && npm run check:hygiene && npm run typecheck && npm run build && npm test
```

Report what you ran and the actual results. Do not claim a check passed unless you ran it.
