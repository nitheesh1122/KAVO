import type { MappingField } from '@kavo/shared';

import type { CategoryAction, Kind, MappingBand } from './policy.js';
import type { JevAnswers, JevQuestions, JevState } from './types.js';

/*
 * Inputs and results of the decision layer (SMELL-3: split out of
 * decisionLayer.ts, which re-exports everything here).
 */

export interface DecideRequest {
  source: 'app' | 'job';
  questions: JevQuestions;
  state: JevState;
  /**
   * Caches the answer under this key instead of the full request. D1 uses the
   * header fingerprint so every upload of the same bank layout is free (§10.2).
   */
  cacheKey?: string;
}

export interface DecideResult {
  answers: JevAnswers;
  fromCache: boolean;
  costUsd: number;
}

/** Usage counters a batch accumulates into `decisionStats` (§5.4). */
export interface DecisionStats {
  calls: number;
  cacheHits: number;
  costUsd: number;
  degraded: boolean;
}

export type MappingDecision =
  | {
      status: 'answered';
      /** Field → header, for every field Jev placed in a column. */
      suggestion: Partial<Record<MappingField, string>>;
      confidence: Partial<Record<MappingField, number>>;
      band: MappingBand;
      stats: DecisionStats;
    }
  | { status: 'unavailable'; stats: DecisionStats };

export interface RowInput {
  description: string;
  structuralKind: 'income' | 'expense';
  /** The row's own merchant key, used unless D3 matches an existing one. */
  ownMerchantKey: string;
}

export interface RowDecision {
  category: CategoryAction;
  kind: Kind;
  merchantKey: string;
}

/** D5 input per budget: ratios and day counts only (decision 14). */
export interface BudgetInput {
  category: string;
  /** Whole percent of the limit used. */
  usedPct: number;
  daysElapsed: number;
  daysInMonth: number;
  /** Percent of the limit the month would end at, at the current pace. */
  pacePct: number;
  /** Percent of the current limit spent in each of the previous months, most recent first. */
  previousPcts: readonly number[];
}

/** D6 input per flagged bill: no amounts. */
export interface ReminderInput {
  description: string;
  category: string;
  daysUntilDue: number;
  paidThisCycle: boolean;
  /** Days early (negative) or late (positive) for recent cycles, most recent first; null = no payment found. */
  pastOffsets: readonly (number | null)[];
}

/** D7 input: a new row and its same-amount candidates (descriptions and day gaps only). */
export interface DuplicateCheckInput {
  description: string;
  candidates: readonly { description: string; dayGap: number }[];
}

export interface CategorizeContext {
  /** Up to 20 of the user's existing merchant keys (D3 options). */
  existingMerchantKeys: readonly string[];
  /** Up to 3 recent user corrections, fed back as examples (P6). */
  examples: readonly { description: string; category: string }[];
  hasDebitCreditColumns: boolean;
}
