# Kavo — Decision Ledger

> Every design decision that shapes the Kavo v1 build, resolved through the **TypeSafe Jev API** (`model: jev-latest`, `POST https://api.typesafe.ai/v1/systemone`) on 2026-09-27.
> Method: batched Speculative Fan-Out calls; close calls re-asked with sharper context; final ties decomposed into atomic Noul judgments and composed by pre-committed rules.
> Raw request/response evidence: archived in `.commandcode/backup-docs.zip`. Build spec that consumes these decisions: `docs/KAVO_SYSTEMS_DESIGN.md`.

**Confidence policy** (applied consistently): confidence ≥0.6 → adopted · 0.45–0.6 → adopted + watch flag · <0.45 → re-asked; if still unresolved → decomposed and composed by rule; residual uncertainty flagged in the spec.

---

## Round 1 — architecture decisions (13 questions, one call)

Model `jev-1.13.0` · 904 ms · 1,871 in / 550 out tokens.

| ID | Decision | Jev choice | Confidence | Notes |
|---|---|---|---|---|
| d01 | Backend runtime | `express_mongoose` | **1.00** | Unanimous vs Fastify/NestJS |
| d02 | Async processing | `inprocess_queue` | **0.83** | p-queue + node-cron; no Redis in v1 |
| d03 | Auth token model | `access_refresh` | 0.13 | → re-asked in Round 2 |
| d04 | Money representation | `integer_minor` | **0.65** | Integer minor units (paise) |
| d05 | Transfer in enum | `two_kinds` | 0.01 | Dead tie → re-asked |
| d06 | Review storage | `separate_queue` | 0.23 | → decomposed in Round 4 |
| d07 | Low-confidence mapping UX | `confirm_then_resume` | **0.94** | `needs_confirmation` batch + editor |
| d08 | Hosting | `render_vercel_atlas` | **0.82** | Docs' stack confirmed |
| d09 | Observability | `pino_sentry` | **0.96** | Structured logs + error tracking |
| d10 | Password hashing | `bcryptjs` | **0.89** | Pure JS, Windows-safe |
| d11 | Session/CSRF model | `cookie_csrf` | **0.81** | httpOnly refresh cookie + CSRF token |
| d12 | Repo & contract | `monorepo_shared` | 0.58 | → confirmed in Round 2 |
| d13 | Review UX scope | `badges_and_filter` | 0.25 | Flip-flopped later → decomposed in Round 4 |

## Round 2 — refinement of the four close calls (5 questions)

Model `jev-1.13.0` · 705 ms · 1,127 in / 197 out tokens.

| ID | Decision | Jev choice | Confidence | Outcome |
|---|---|---|---|---|
| r03 | Token model with security context | `access_refresh` | **0.98** | **ADOPTED** — rotating refresh + reuse detection |
| r05 | Kinds conflict (docs vs decision layer) | `three_kinds` | **0.81** | **ADOPTED** — `income \| expense \| transfer` |
| r12 | Repo layout, second pass | `monorepo_shared` | **0.77** | **ADOPTED** — npm workspaces + shared Zod package |
| r06 | Review storage, second pass | `separate_queue` | 0.27 | Leaned same way but unresolved → Round 4 |
| r13 | Review UX, second pass | `badges_and_filter` | 0.16 | Still unresolved (probs 0.58/0.42) → Round 4 |

## Round 3 — feature, privacy & product decisions (12 questions)

Model `jev-1.13.0` · 802 ms · 2,107 in / 520 out tokens.

| ID | Decision | Jev choice | Confidence | Outcome |
|---|---|---|---|---|
| insights_v1 | Insights surface in v1 | `deterministic_strip` | **0.90** | **ADOPTED** — computed strip, no AI |
| currency_v1 | Currency handling | `inr_only` | **0.99** | **ADOPTED** — INR, code stored per row |
| dedupe_scope | Duplicate protection | `exact_only` | 0.51 | Watch; refined in Round 4 |
| review_store | Review storage | `separate_queue` | 0.07 | → Round 4 |
| privacy_payload | What we send to TypeSafe | `description_and_amount` | 0.43 | Re-asked as decomposed privacy question → Round 4 (flipped to `description_only`) |
| privacy_notice | Disclosure approach | `first_upload_notice_plus_privacy_page` | **0.94** | **ADOPTED** |
| reprocess_action | Re-run after correction | `visible_reprocess` | **0.91** | **ADOPTED** — "apply to similar" action |
| review_ux | Review UX | `full_review_page` | 0.50 | Flip-flopped vs Round 1/2 → Round 4 |
| recovery_v1 | Account recovery | `deferred_admin_reset` | 0.33 | Low confidence → Round 4 (flipped) |
| budget_model | Budget lifecycle | `hybrid` | 0.41 | Low confidence → Round 4 (resolved to standing rule) |
| onboarding_steps | First-run scope | `upload_only` | **0.64** | **ADOPTED** — exactly Kavo's flow |
| date_ambiguity | Ambiguous DD/MM vs MM/DD | `per_file_confirm` | **0.98** | **ADOPTED** — folded into mapping confirmation |

## Round 4 — decomposition & composition (8 atomic Nouls)

Model `jev-1.13.0` · 730 ms · 1,086 in / 158 out tokens. Atomic judgments, combined by pre-committed rules (deterministic composition in code — the TypeSafe-recommended pattern).

| Atomic question | noul |
|---|---|
| Guided review page materially improves trust? (`q_review_trust`) | 0.54 |
| Dedicated review page is a significant scope risk for solo v1? (`q_review_scope`) | **0.66** |
| Sending amounts materially weakens the trust-first privacy position? (`q_amount_privacy`) | **0.81** |
| Do amounts materially improve categorization accuracy? (`q_amount_value`) | 0.65 |
| Separate collection meaningfully better audit trail? (`q_audit_trail`) | **0.60** |
| Per-month budget overrides meaningfully useful? (`q_budget_flex`) | 0.57 |
| Manual reset materially worse UX / trust risk? (`q_recovery_ux`) | **0.60** |
| Near-duplicates common enough for v1 handling? (`q_fuzzy_dupes`) | 0.54 |

**Pre-committed composition rules and outcomes:**

| Final decision | Rule | Outcome |
|---|---|---|
| review_ux | full page only if trust ≥0.55 **and** scope risk ≤0.55 | **`badges_and_filter`** (scope risk 0.66 wins) |
| review_store | separate queue if audit ≥0.6 | **`separate_queue`** (0.60) |
| privacy_payload | description-only if amount-privacy ≥0.6 | **`description_only`** (privacy 0.81 → amounts never leave the server) |
| budget_model | hybrid if override-value ≥0.6 | **`standing_rule`** (0.57 → lean v1 wins) |
| recovery_v1 | email reset if lockout-risk ≥0.5 | **`email_reset_link`** (0.60) |
| dedupe_scope | +Jev fuzzy if near-dup frequency ≥0.5 | **`exact_plus_fuzzy`** (0.54 — watch flag) |

---

## Final adopted matrix (traceability)

| # | Decision | Adopted | Source | SDD § |
|---|---|---|---|---|
| 1 | Stack: TypeScript, Express + Mongoose | Express + Mongoose | d01 (1.00) | §3 |
| 2 | Async: in-process p-queue + node-cron (no Redis) | ✔ | d02 (0.83) | §10 |
| 3 | Auth: 15-min access token + rotating refresh cookie + CSRF | ✔ | r03 (0.98) | §9 |
| 4 | Money: integer minor units (paise), signed | ✔ | d04 (0.65) | §5 |
| 5 | Kinds: `income \| expense \| transfer` | ✔ | r05 (0.81) | §5.5 |
| 6 | Review items in a dedicated collection | ✔ | Round 4 (0.60) | §5.6 |
| 7 | Low-confidence mapping → `needs_confirmation` + editor | ✔ | d07 (0.94) | §7 |
| 8 | Hosting: Render + Vercel + Atlas | ✔ | d08 (0.82) | §12 |
| 9 | Observability: pino + Sentry | ✔ | d09 (0.96) | §10 |
| 10 | Hashing: bcryptjs cost 12 | ✔ | d10 (0.89) | §9 |
| 11 | CSRF: cookie + double-submit token | ✔ | d11 (0.81) | §9 |
| 12 | Monorepo with shared Zod contracts | ✔ | r12 (0.77) | §4 |
| 13 | Review UX: inline badges + needs-review filter (no dedicated page in v1) | ✔ | Round 4 (0.66 scope risk) | §8 |
| 14 | **Privacy: only descriptions (and derived labels) are sent to TypeSafe — never amounts, notes, or identity** | ✔ | Round 4 (0.81) | §9.6, §7 |
| 15 | Privacy notice before first upload + permanent privacy page | ✔ | 0.94 | §8, §9.6 |
| 16 | Ambiguous dates → confirm once per file in mapping step | ✔ | 0.98 | §7 |
| 17 | Budgets: standing monthly rule (no month rows, no overrides in v1) | ✔ | Round 4 (0.57) | §5.7 |
| 18 | Duplicates: exact hash (unique index) + Jev near-duplicate judgment → review item | ✔ (watch) | Round 4 (0.54) | §7 |
| 19 | Dashboard insight strip (deterministic, no AI) | ✔ | 0.90 | §8 |
| 20 | Onboarding: welcome → upload → confirm → dashboard | ✔ | 0.64 | §8 |
| 21 | Currency: INR only, code persisted per row | ✔ | 0.99 | §5 |
| 22 | Account recovery: minimal email-based password reset (supersedes Kavo's deferral) | ✔ | Round 4 (0.60) | §9 |
| 23 | Correction → visible "apply to similar transactions" action | ✔ | 0.91 | §8, §7 |

## Supersessions (this ledger overrides the older docs)

- **Original Kavo doc, §4.3** `amount: Number` → **integer minor units** (decision 4). **§2.6/§4.4** month-keyed budgets → **standing rule** (17). **§2.1/§4.1** single JWT → **access + refresh rotation** (3); **forgot-password deferred** → **minimal email reset included** (22). Kinds enum (5), review surface (6, 13, 18), privacy policy (14), insight strip added (19).
- **KAVO_JEV_DECISION_PLAN.md** §2 D2/D4 state spec said "signed amount" was sent to Jev → **superseded by decision 14**: amounts never leave the server; D2/D4 receive the *structural kind label* (e.g. "likely expense") instead of the number.
- Fin-Pod docs (float amounts, month/year budgets, rule-based categorizer) are archived context (backup: `.commandcode/backup-docs.zip`); this ledger + `KAVO_SYSTEMS_DESIGN.md` govern the build.

## Watch list

| Item | Why watching | Trigger to revisit |
|---|---|---|
| Fuzzy near-duplicate judgment (18) | Borderline 0.54; adds a Jev call per suspicious pair | If false-positive review items exceed ~1 per upload in real use, drop to exact-only |
| Review queue volume | Cold start = high uncertainty → many pending items | If pending items consistently exceed ~10% of a batch, sharpen D2 question wording before adding UX |
| `description_only` accuracy (14) | Amounts did carry some signal (0.65); we chose privacy anyway | If categorization eval on real statements falls below 90%, revisit question wording first, payload second |
| Insight strip copy | Deterministic only — must never imply AI judgment | If users ask for deeper insights, that is the M3 Jev-ranked feed, not a tweak here |

## Phase A implementation notes & open gaps (2026-12-16)

Recorded per AGENTS.md rule 11. **Resolved** items are implementation defaults that no spec
section fixes; they can be changed without re-deciding anything else. **Open** items are genuine
gaps that block later phases and must be resolved (via Jev where judgment applies) before that
phase's code is written.

| # | Item | Status | Resolution / what is needed |
|---|---|---|---|
| A1 | TypeSafe wire format | Resolved | The repo had no request/response sample (`.commandcode/backup-docs.zip` is not present). `client.ts` follows the published System One reference: body `{model, state, questions}`, Bearer auth, answers typed `noul`/`choice`/`score`/`refusal`, `usage.{input_tokens, output_tokens, cost}`. Every response is schema-validated, so a format difference fails into the review path and can't produce a wrong answer. **Confirm with the §13 smoke call** (one live call) and record a fixture; also confirm that `usage.cost` is USD. |
| A2 | Breaker failure limit, retry backoff | Resolved | 5 consecutive failures open the breaker; retries back off 500 ms → 1 s → 2 s (cap 4 s). Both are in `services/jev/policy.ts`. |
| A3 | Console email transport in production | Resolved | Env validation refuses `EMAIL_PROVIDER=console` when `NODE_ENV=production`, because it would print reset links into the logs. **A real provider must be added before Phase F.** |
| A4 | Reset link format | Resolved | `APP_URL/reset-password#token=…`. A fragment rather than a query string, so the token never reaches a server log or a `Referer` header. Starting a new reset invalidates any earlier unused link. |
| A5 | Login/refresh cookie mechanics | Resolved | Refresh cookie `kavo_rt` is httpOnly, Path=`/api/v1/auth`, SameSite=Lax, and Secure in production. CSRF cookie `kavo_csrf` is readable and carries a server-signed `nonce.hmac` token, which must be echoed in `X-CSRF-Token`. CSRF is enforced on every `/api/v1` mutation outside the §6 exempt list, including `logout`. |
| A6 | Same-site hosting requirement | **Open (Phase F)** | SameSite=Lax cookies and the readable CSRF cookie only work if the SPA and API are on the same site, e.g. `app.<domain>` and `api.<domain>` with `COOKIE_DOMAIN=<domain>`. Default `*.vercel.app` and `*.onrender.com` hostnames are cross-site and **will not work**. Pick the production domain layout before deploying. |
| A7 | v1 category list | **Resolved 2026-12-16** (product owner) | Food & Dining · Groceries · Transport · Shopping · Bills & Utilities · Rent & Housing · Health · Entertainment · Travel · Education · EMI & Loans · Investments · Income, plus `Other`. Names live in `shared/src/constants/categories.ts`; the D2 guidance per category lives in `questions.ts` (`CATEGORY_GUIDANCE`, type-checked against the list). Renaming one bumps `JEV_QUESTION_SET_VERSION`. |
| A8 | D1 sample rows vs. decision 14 | **Resolved 2026-12-16** (product owner: option a) | D1 sends header names plus up to 5 sample rows, each cell passed through `maskSampleCell`: money-shaped cells → `<amount>`, emails, UPI handles and mobile numbers → `<contact>`, blanks → `<empty>`. Dates and description text pass through. The privacy guard still rejects any unmasked amount. Privacy notice bumped to version 2 to disclose the masked sample rows. |
| A9 | `GET /healthz` path | Resolved | Served at `/api/v1/healthz`, following §6 where every route sits under `/api/v1`. |
| A10 | Dr/Cr indicator column | Resolved | Some bank exports pair an unsigned amount with a `Dr`/`Cr` column, which §7 doesn't list among the D1 fields. Added as an optional `drCr` mapping field (`shared/src/schemas/upload.ts`), valid only together with `amount`. Indicator values are read structurally (`DR`/`D`/`Debit`/`Withdrawal` vs `CR`/`C`/`Credit`/`Deposit`); anything else is reported as `INVALID_DR_CR`. |
| A11 | Ingestion parsing rules (Tier A) | Resolved | Encoding order: BOM → BOM-less UTF-16 → strict UTF-8 → **Windows-1252** fallback (§9.4 names only UTF-8/16; the §14 corpus requires a second non-UTF-8 encoding). Binary/PDF files are rejected as `NOT_TEXT`. Two-digit years are 20YY. Numeric day/month order is proven from the data (a part above 12) or confirmed by the user, never guessed. Descriptions are stored whitespace-trimmed but otherwise unaltered. A zero-amount row is reported as `AMOUNT_ZERO`, not imported. Duplicate header names are disambiguated as `Name (2)`. |
| A12 | Resuming a paused batch without keeping the file | Resolved | §9.4 says the raw file never reaches disk, yet a `needs_confirmation` batch must resume after the user answers. The file is decoded and parsed **in the upload request**; only the parsed cells go to an `uploadstaging` document, which is deleted as soon as the batch finishes or fails, and by a **24-hour TTL** regardless. A batch whose staging has expired fails with `STAGING_EXPIRED` and the user re-uploads. File-level problems are rejected synchronously (`UPLOAD_PARSE_FAILED` with a reason); row-level ones are reported on the batch. |
| A13 | Category source for undecided rows | Resolved | When Jev answers (even at low confidence) the row is `categorySource: 'jev'`. When no decision could be made (no key, outage, breaker open) the row is `'import'` with `Other` + pending review (`JEV_UNAVAILABLE`), so a retry job can tell the two apart. |
| A14 | D1 mapping cache scope | Resolved | D1 answers are cached by header fingerprint **across users** (§10.2), because column headers are layout metadata, not personal data. Sample rows still go through `maskSampleCell`. A mapping the user confirms applies to that batch only, for now. |
| A15 | Storing privacy-notice acceptance | Resolved | §8.2 asks for a notice before the first upload, "accepted once, stored on user prefs", with no endpoint. Added `prefs.privacyNoticeVersion` (the `PRIVACY_NOTICE.version` accepted, `null` until then) and `PATCH /me/prefs` (`{hideAmounts?, privacyNoticeVersion?}`; only the current version is accepted). `POST /uploads` refuses with a new code `PRIVACY_NOTICE_REQUIRED` (403) until the current version is accepted, so consent is enforced by the server, not only shown by the UI. A new notice version makes everyone accept again. |
| A16 | Completing onboarding | Resolved | §8.1 routes first-run users through welcome → upload → confirm but defines no way to finish. Added `POST /me/onboarding/complete`: it sets `onboarding.completedAt` once (idempotent) and needs at least one upload in status `done`; otherwise `VALIDATION_FAILED` 409. |
| A17 | Rows for the onboarding confirm screen | Resolved | §8.2 "Here's what we found" needs a batch's rows ordered lowest confidence first, before the Phase C transactions API exists. Added `GET /uploads/:id/rows?limit=` (default 10, max 50), scoped to the owner like the other upload routes; undecided rows (no confidence) come first. Inline fixing on that screen arrives with `PATCH /transactions/:id` in Phase C; until then the screen shows the rows and points to review. |
| A18 | Retry job details | Resolved | §10.1 names a 15-minute `retryJob` without detail. It re-asks D2–D4 for rows still `categorySource: 'import'` + pending review (A13), oldest first, at most 500 rows per run, grouped by batch; it also runs 30 s after boot. The structural kind is read again from the stored amount's sign, exactly as at upload. Updates match only rows that are still undecided, so a user edit made meanwhile always wins. The same policy bands apply: a confident answer resolves the review item (`resolution.by: 'jev'`, a new allowed value), a medium/low one keeps it pending with the new reason. Rows Jev still cannot answer stay untouched. Nothing runs while the layer is unconfigured or the breaker is open. |
| A19 | Transaction edits and the review queue | Resolved | §6 lists the endpoints without these details. **Category edit** (PATCH or resolving a review item) sets `categorySource: 'user'`, clears the confidence, and resolves the open category item (`by: 'user'`); Jev never overwrites it, including during retries and "apply to similar". **Amount edit** stays signed integer paise, non-zero; the sign is the structural direction, so `kind` follows it unless the row is a transfer. The dedupe hash keeps the imported identity, so re-uploading the original statement still finds the row. **Delete** removes the row and its review items; re-uploading a statement that contains it imports it again. **Dismiss** ("this category is right") closes the item and marks the row reviewed without changing its category or source. **Apply to similar** needs a user category on the source row and re-asks D2 for at most 200 of the user's rows with the same `merchantKey` that the user hasn't set, with the correction as the first example; when Jev is unavailable nothing changes and the response says `degraded`. The reminder fields of `PATCH /transactions/:id` arrive with Phase D. `GET /transactions` also returns `meta.pendingReview` for the "Needs review (n)" chip, and text search (`q`) is a literal, case-insensitive match. |
| A20 | Dashboard figures, range and charts | Resolved | §6/§8.2 leave these open. **Figures:** income and spending are the sums of `kind: income` and `kind: expense` rows; transfers are excluded from both and from net, reported as `transferNetMinor`, and still counted in `count`. Net = income + spending. All sums are integer paise on the server; `by-category` covers spending only, largest first, with each share in basis points so the client never divides money. Reconciliation (Phase C DoD) is tested per sample statement: net + transfers equals the manifest's credit + debit totals, and the list, category split and trend agree to the paisa. **Range:** presets (latest month · 3 months · 6 months · all time) are anchored on the month of the user's latest transaction, not today, so an older statement still shows data; a new `GET /dashboard/bounds` gives the earliest and latest dates. The choice lives in the URL and in `sessionStorage` for the browser session ("persisted per session"). The trend shows the 6 months ending with the range's last month; insights compare the range's last month with the one before. **Insight strip (decision 19):** a spending line and an income line when the previous month has data, then up to 3 categories with the biggest change in rupees (or "new spending on X"). It is plain arithmetic with fixed wording. **Charts:** hand-drawn SVG and HTML instead of Recharts (§8.3). Two small charts did not justify the dependency, and this keeps hover, keyboard focus, a table view and validated colours (income `#047857` solid, spending `#B91C1C` dashed) under our control. **Aggregate cache (§10.2):** not added yet. Indexed aggregations are fast at v1 scale, and a 60-second cache would show stale totals right after an edit; revisit if it becomes a measured need. |
| A21 | Preset statement layouts and the Kavo template | Resolved (product owner, 2026-12-18) | Users should not have to map columns for formats Kavo already knows. Preset layouts are maintained by the Kavo team, apply to every user, and are checked before D1. A preset matches only when the whole header row is identical, ignoring case and spacing. That makes it a declared file format, not alias-based judgment: there is no partial or keyword matching, and every other file still goes to D1 or the user. A matched batch records `layoutId`, and its date order comes from the preset when the preset declares one. The first preset is the **Kavo template** (`Date, Description, Amount`; dates day-first; minus for money out), downloadable from the upload screen. Real bank layouts are added from exact header rows of real exports (`backend/src/services/ingest/layouts.ts`). A user's own confirmed mapping is still not remembered for later uploads (owner's choice: presets instead). The column form now asks only for date, description and amount (one column, or money in and out). Dr/Cr appears only as a single opt-in question, Balance is no longer asked (Kavo never used it), and the preview table is replaced by example values inside each option. |
| A22 | Budgets and reminders (Phase D) | Resolved | **Budgets:** one standing monthly limit per spending category (Income can't be budgeted). Pausing (`isActive: false`) keeps the rule but leaves it out of status. Status covers the month of the latest transaction unless `month` and `year` are given. Spent, percent used, pace and up to 3 earlier months (only months with data) are integer arithmetic in code. **D5** gets them as text, with percentages rounded to the nearest 5 and day counts; amounts never leave (decision 14). All active budgets are rated in one call. A rating counts at Score confidence ≥0.6 (Score level read from the criterion-keyed probabilities, else as a 0-based index), and "will exceed" at Noul ≥0.6. A missing or unsure rating shows the last label for the same month marked *stale*, or no label at all — never a locally computed one. Labels map to words, icons and colours in `features/budgets/severity.ts` (emerald / amber / coral). **Reminders:** flagging a transaction requires its next due date, and repeats are monthly on the same day (clamped in short months). Already-passed dates roll forward. "Paid this cycle" means a non-income row from the same `merchantKey` has posted since the previous due date. Past timing is the nearest such row within ±15 days of each of the last 3 due dates, a matching window rather than a judgment. **D6** gets the description, category, days to due, paid / not-paid and past timing as text, never amounts. A bill is surfaced at Noul ≥0.6, and priority only orders the list. When Jev is unavailable nothing is surfaced and everything stays under "All". Live accuracy evals (30 D5 budgets including monotonicity, 20 D6 scenarios including "due in 3 days but already paid") live in `backend/tests/eval/` and run when `TYPESAFE_API_KEY` is set; they become a nightly CI gate in Phase E. |
| A23 | Settings, password change, account deletion and login backoff (Phase E) | Resolved | §8.2 lists "change password" on Settings, but §6 has no endpoint for it. Added `POST /auth/change-password` (`{currentPassword, newPassword}`, session + CSRF). It re-checks the current password, revokes **every** refresh family and unused reset token (§9.3), then starts a new session on the calling device so it stays signed in. A wrong current password returns `INVALID_CREDENTIALS` 400 with a field error. **`DELETE /me`** (session + CSRF) removes sessions first, then reset tokens, staging, review items, transactions, budgets and batches, and the user row last, so a retry after a partial failure still finds the account; it then clears the cookies. `jevcache`/`jevdecisions` hold no user id. The UI asks the person to type DELETE; the API needs no body. **Login backoff** (§9.2 "progressive backoff"): after 5 wrong passwords in a row for an email, each further failure locks it for 2 s, then 4 s, and so on up to 15 min. Unknown emails behave identically, success clears the count, and an email is forgotten after an hour without failures. This is in-memory, matching single-instance v1. **Reset emails** are limited to 5 per 15 minutes per IP so the form can't flood an inbox. Settings also exposes the existing **hide amounts** preference. |
| A24 | Near-duplicates (D7), correction rate, sorting banner and failure drills (Phase E) | Resolved | **Near-duplicates** (decision 18, plan D7). After each upload, code finds candidates: same user, same amount, dated within 2 days, different text, from an *earlier* upload (two same-amount rows in one file are usually separate payments), up to 3 per row and 50 checks per batch. One D7 call per batch gets descriptions and day gaps only, never the amount, and answers with a Choice of candidate or `none`. Only a named candidate at ≥0.8 opens a `duplicate` review item, kept strict because noise is the watch risk. The user keeps both or deletes the new row; deleting also closes that row's other open questions. If Jev is unavailable the batch is marked `duplicateCheckPending` and the retry job runs the check later; nothing is flagged or dismissed without Jev. **Correction rate** (§10.3): each row keeps `jevCategory`, the category Jev chose. The KPI is the share of the last 30 days' Jev-decided rows whose category the user changed to something else. It is logged once a day as counts only (`kpi: jev_correction_rate`). **Banner** (§10.4): the app polls `/healthz` and shows "Automatic sorting is paused" (breaker open) or "isn't switched on yet" (no key), dismissible for the session. **Drills** (`backend/tests/integration/drills.test.ts`) cover Jev down, cost breaker open and a crashed job, each passing with zero fallback rules. |
| A25 | Security pass and evals in CI (Phase E) | Resolved | **Security pass.** An automated audit fails the build if any `logger.*({…})` call in `backend/src` logs a field from the redaction list (§10.3); the logger also masks those fields three levels deep. Tests pin the helmet headers (HSTS, CSP `default-src 'self'`, nosniff, frame and referrer policy, no `x-powered-by`), CORS (credentials only for `CORS_ORIGIN`; the allow-origin header always names that origin, so browsers refuse other sites), the 100 kB JSON limit, and that query operators (`$ne`, `$gt`, `$regex`) in bodies or filters are rejected with 400. The web app's own CSP and HSTS are set at the hosting layer in Phase F. **Evals.** Fixtures in `backend/tests/eval/`: D2 has 100 labelled descriptions (target ≥90%), D1 has 10 header layouts (≥9 exact), and D5/D6 are as in A22. Fixture and privacy checks always run. Live checks run only with a key, using an in-memory cache and a dedicated question-set version, and fail fast and clearly when Jev is unreachable. The nightly **Jev evals** workflow runs them with the `TYPESAFE_API_KEY` secret and a 2 USD cost cap, and announces when it is skipped. **Test stability.** The backend runs at most 4 test files in parallel with a 60-second per-test budget; local Playwright runs use 4 workers with 20-second waits, because bcrypt at cost 12 runs on a single thread. |

## Design system decisions (2026-12-16)

Set with the product owner: a **friendly consumer-app feel**, equal priority for **mobile and
desktop**, and a placeholder wordmark until the real logo arrives.

| # | Decision | Why |
|---|---|---|
| D1 | **Text-safe `*-ink` shades** (`emerald-ink #047857`, `coral-ink #B91C1C`, `amber-ink #B45309`, `blue-ink #1D4ED8`) are used for text and for fills that carry white text. The §8.3 brand values are kept for fills, icons and charts. | The approved brand colours fail WCAG AA (4.5:1) as text on white: emerald ≈2.5, coral ≈3.8, amber ≈2.1, blue ≈3.7. §8.3 also requires AA, so the palette is extended, not replaced. `frontend/tests/contrast.test.ts` enforces every text pairing. |
| D2 | **Typeface: Plus Jakarta Sans** (variable, self-hosted through `@fontsource-variable`). | Shortlist tested in Chromium for the ₹ glyph and tabular figures. Onest and Outfit lack ₹; DM Sans lacks tabular figures. Of the rest, Plus Jakarta Sans fit the friendly brief best (runner-up: Figtree). |
| D3 | **Icons: lucide-react.** | Consistent stroke icons, tree-shaken, and each icon is paired with text (colour is never the sole signal). |
| D4 | **Navigation: navy sidebar from `md` up; bottom tab bar on phones.** | §8.1 sets the sidebar but doesn't specify mobile. A bottom bar keeps navigation within thumb reach. |
| D5 | **A `display` size (40px), marketing page only**, alongside the §8.3 scale of 14/16/20/28. | A consumer landing hero needs a larger size; the app UI stays on the four-step scale. |
| D6 | **Accessibility gate:** axe (WCAG 2.1 A/AA) runs in Playwright on every screen at 1280px and 390px. | Turns §8.3's "WCAG AA minimum" into a blocking check. |

## Runtime & dependency policy (2026-12-16)

| # | Decision | Why |
|---|---|---|
| R1 | **Runtime: Node.js 24 LTS** (`.nvmrc` `24`, engines `>=24.15.0 <25`, `@types/node` 24.x). **Supersedes** "Node 20" in KAVO_SYSTEMS_DESIGN.md §3. Approved by the product owner. | Node 20 reached end-of-life in April 2026, and Node 22 leaves LTS support in April 2027, before v1 will have been in production long. Node 24 is the current LTS (supported until April 2028). The ecosystem already needs Node 22 or later: jsdom 31 and jest-dom 8 no longer support Node 20. Render and Vercel both run Node 24. |
| R2 | **Dependabot:** minor and patch updates arrive as one grouped weekly PR. Major updates to React, React Router, Vite, Tailwind CSS, Vitest, jest-dom and `@types/node` are ignored. jsdom moves to 31 now that the runtime is Node 24. | Those majors change the approved stack (§3) and each needs its own ledger entry before adoption. Vite 8 also crashes npm's resolver in this monorepo (see README). jest-dom 8 requires Vitest 5, which is a separate test-stack upgrade. |
