import { CATEGORIES, type Category, OTHER_CATEGORY } from '@kavo/shared';

import type { JevAnswer } from './types.js';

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

// ---- Applying answers (Tier C). Pure functions: answer in, action out. ------

/** A Choice answer's top candidates, highest first — shown on review items. */
export function topCandidates(answer: JevAnswer | undefined, n = 3) {
  if (answer?.type !== 'choice') return [];
  return Object.entries(answer.probabilities)
    .sort(([, a], [, b]) => b - a)
    .slice(0, n)
    .map(([value, probability]) => ({ value, probability }));
}

export type ReviewReason = 'LOW_CONFIDENCE' | 'MEDIUM_CONFIDENCE' | 'JEV_UNAVAILABLE';

export interface CategoryAction {
  category: Category;
  confidence: number | null;
  /** Set when the row must appear in review; `null` means the answer is acted on as is. */
  review: ReviewReason | null;
  candidates: { value: string; probability: number }[];
}

const isCategory = (value: string): value is Category =>
  (CATEGORIES as readonly string[]).includes(value);

/**
 * D2 bands: ≥0.85 assign · 0.6–0.85 assign + review · <0.6 `Other` + review.
 * A missing or malformed answer leaves the decision unmade: `Other` + review —
 * never a guess (AGENTS.md rule 9).
 */
export function applyCategory(answer: JevAnswer | undefined): CategoryAction {
  if (answer?.type !== 'choice' || !isCategory(answer.choice)) {
    return {
      category: OTHER_CATEGORY,
      confidence: null,
      review: 'JEV_UNAVAILABLE',
      candidates: [],
    };
  }
  const candidates = topCandidates(answer).filter((c) => isCategory(c.value));
  switch (bandFor('D2', answer.confidence)) {
    case 'act':
      return { category: answer.choice, confidence: answer.confidence, review: null, candidates };
    case 'act_and_review':
      return {
        category: answer.choice,
        confidence: answer.confidence,
        review: 'MEDIUM_CONFIDENCE',
        candidates,
      };
    case 'review':
      return {
        category: OTHER_CATEGORY,
        confidence: answer.confidence,
        review: 'LOW_CONFIDENCE',
        candidates,
      };
  }
}

export type Kind = 'income' | 'expense' | 'transfer';

/** D4: the structural kind stands unless Jev disagrees at ≥0.9 (P5). */
export function applyKind(structural: 'income' | 'expense', answer: JevAnswer | undefined): Kind {
  if (answer?.type !== 'choice') return structural;
  const choice = answer.choice;
  if (choice !== 'income' && choice !== 'expense' && choice !== 'transfer') return structural;
  return choice !== structural && meetsCutoff('D4', answer.confidence) ? choice : structural;
}

/** D3: attach to an existing merchant key at ≥0.8; otherwise use the row's own key. */
export function applyMerchant(
  answer: JevAnswer | undefined,
  existingKeys: readonly string[],
  ownKey: string,
): string {
  if (answer?.type !== 'choice') return ownKey;
  return existingKeys.includes(answer.choice) && meetsCutoff('D3', answer.confidence)
    ? answer.choice
    : ownKey;
}

export type MappingBand = 'auto' | 'auto_with_review' | 'needs_confirmation';

/** D1 bands over the least confident field: all ≥0.9 auto · ≥0.6 auto + review · else confirm. */
export function mappingBand(confidences: readonly number[]): MappingBand {
  if (confidences.length === 0) return 'needs_confirmation';
  const band = bandFor('D1', Math.min(...confidences));
  return band === 'act'
    ? 'auto'
    : band === 'act_and_review'
      ? 'auto_with_review'
      : 'needs_confirmation';
}
