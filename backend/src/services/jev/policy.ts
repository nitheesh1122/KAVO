/**
 * Tier C — answer-handling policy (KAVO_JEV_DECISION_PLAN.md §5). This file is
 * the exhaustive home of every number that decides how Kavo acts on a Jev
 * answer. Nothing here judges meaning; it encodes risk tolerance only.
 * Band values are the spec defaults, to be calibrated against eval runs (§15.1).
 */

/** Three-way bands: act · act and flag for review · review (decision unmade). */
export const BANDED_DECISIONS = {
  /** D1 column mapping: all ≥0.9 auto · 0.6–0.9 auto + review · <0.6 needs_confirmation. */
  D1: { act: 0.9, actAndReview: 0.6 },
  /** D2 category: ≥0.85 assign · 0.6–0.85 assign + review · <0.6 Other + review. */
  D2: { act: 0.85, actAndReview: 0.6 },
} as const;

/** Single cutoffs: the answer is used only at or above the value. */
export const CUTOFF_DECISIONS = {
  /** D3 merchant match: ≥0.8 attach to the existing key, else create one. */
  D3: 0.8,
  /** D4 kind: overrides the structural kind only at ≥0.9. */
  D4: 0.9,
  /** D5 severity: below this, keep the last cached label and mark it stale. */
  D5: 0.6,
  /** D6 reminders: ≥0.6 surfaced as due soon; otherwise listed under "All". */
  D6: 0.6,
} as const;

export type Band = 'act' | 'act_and_review' | 'review';

export function bandFor(decision: keyof typeof BANDED_DECISIONS, confidence: number): Band {
  const bands = BANDED_DECISIONS[decision];
  if (confidence >= bands.act) return 'act';
  if (confidence >= bands.actAndReview) return 'act_and_review';
  return 'review';
}

export function meetsCutoff(decision: keyof typeof CUTOFF_DECISIONS, confidence: number): boolean {
  return confidence >= CUTOFF_DECISIONS[decision];
}

/** Outage behaviour: 3 attempts with exponential backoff, each call ≤ JEV_TIMEOUT_MS. */
export const RETRY = { attempts: 3, baseDelayMs: 500, maxDelayMs: 4_000 } as const;

export function backoffDelayMs(attempt: number): number {
  return Math.min(RETRY.baseDelayMs * 2 ** (attempt - 1), RETRY.maxDelayMs);
}

/** HTTP statuses worth retrying: timeouts, rate limits and server/overload errors. */
export function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/** Circuit breaker: cost cap comes from JEV_MONTHLY_BUDGET_USD; failures from here. */
export const BREAKER = { consecutiveFailureLimit: 5 } as const;

/** Answer cache: 30-day TTL (§10.2) plus a small in-process layer. */
export const CACHE = { ttlMs: 30 * 24 * 60 * 60 * 1000, memoryEntries: 500 } as const;

/** Batching: one fan-out call per chunk of rows (§7). */
export const BATCHING = { rowsPerCall: 100 } as const;
