import {
  MAPPING_FIELDS,
  type MappingField,
  REMINDER_PRIORITIES,
  type ReminderPriority,
  SEVERITY_LABELS,
  type SeverityLabel,
} from '@kavo/shared';

import type { Logger } from '../../config/logger.js';
import { type Breaker, type BreakerStatus, createBreaker, JevBreakerOpenError } from './breaker.js';
import { type JevAnswerCache, cacheKey, createJevCache } from './cache.js';
import { createJevClient, type JevClient, JevUnavailableError } from './client.js';
import type { JevConfig } from './config.js';
import {
  applyCategory,
  applyDuplicate,
  applyKind,
  applyMerchant,
  applyReminder,
  applySeverity,
  BATCHING,
  type CategoryAction,
  type Kind,
  type MappingBand,
  mappingBand,
  type ReminderAction,
  type SeverityAction,
} from './policy.js';
import { maskSampleCell, PrivacyViolationError } from './privacy.js';
import {
  budgetQuestionIds,
  budgetQuestions,
  duplicateQuestionId,
  duplicateQuestions,
  mappingQuestions,
  NO_COLUMN,
  PRIORITY_CRITERIA,
  reminderQuestionIds,
  reminderQuestions,
  rowQuestionIds,
  rowQuestions,
  SEVERITY_CRITERIA,
} from './questions.js';
import { createTelemetry, type Telemetry } from './telemetry.js';
import type { JevAnswers, JevQuestions, JevState } from './types.js';

export { JevBreakerOpenError, JevUnavailableError, PrivacyViolationError };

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

interface Deps {
  config: JevConfig;
  logger: Logger;
  client?: JevClient;
  cache?: JevAnswerCache;
  telemetry?: Telemetry;
  breaker?: Breaker;
}

/** Failures that leave a decision unmade. Anything else is a bug and propagates. */
function isUnavailable(err: unknown): err is Error {
  return (
    err instanceof JevUnavailableError ||
    err instanceof JevBreakerOpenError ||
    err instanceof PrivacyViolationError
  );
}

/** Percentages are rounded to the nearest 5 before they leave, so they are coarse ratios. */
const roundTo5 = (n: number) => Math.round(n / 5) * 5;
const pctText = (n: number) => `${roundTo5(n)}% of the monthly limit`;

function budgetState(b: BudgetInput) {
  return {
    category: b.category,
    used: `${pctText(b.usedPct)} used`,
    monthProgress: `${b.daysElapsed} of ${b.daysInMonth} days of the month have passed`,
    pace: `at this pace the month would end at about ${pctText(b.pacePct)}`,
    previousMonths:
      b.previousPcts.length === 0
        ? ['no earlier months with this budget']
        : b.previousPcts.map((p, i) => `${i + 1} month(s) ago: ${pctText(p)}`),
  };
}

function dueText(days: number): string {
  if (days === 0) return 'due today';
  return days === 1 ? 'due tomorrow' : `due in ${days} days`;
}

function timingText(offset: number | null, i: number): string {
  const when = `${i + 1} cycle(s) ago`;
  if (offset === null) return `${when}: no payment found`;
  if (offset === 0) return `${when}: paid on the due date`;
  return offset < 0
    ? `${when}: paid ${-offset} day(s) early`
    : `${when}: paid ${offset} day(s) late`;
}

function reminderState(r: ReminderInput) {
  return {
    description: r.description,
    category: r.category,
    dueIn: dueText(r.daysUntilDue),
    paidThisCycle: r.paidThisCycle
      ? 'a payment to this merchant has already posted this cycle'
      : 'no payment to this merchant has posted yet this cycle',
    pastTiming: r.pastOffsets.length === 0 ? ['no earlier cycles'] : r.pastOffsets.map(timingText),
  };
}

const gapText = (days: number) =>
  days === 0 ? 'same day' : days === 1 ? '1 day apart' : `${days} days apart`;

const newStats = (): DecisionStats => ({ calls: 0, cacheHits: 0, costUsd: 0, degraded: false });

const kindLabel = (kind: 'income' | 'expense') =>
  kind === 'income' ? 'likely income' : 'likely expense';

function unmade(row: RowInput): RowDecision {
  return {
    category: applyCategory(undefined),
    kind: row.structuralKind,
    merchantKey: row.ownMerchantKey,
  };
}

/**
 * The decision layer — the only public entry point to Jev (plan §6). Every verb
 * shares the same plumbing:
 *
 *   breaker check → cache → privacy-guarded client call (retries) → telemetry → cache
 *
 * Verbs: `mapColumns` (D1), `categorizeRows` (D2–D4); `scoreBudgets` (D5) and
 * `surfaceReminders` (D6) follow in Phase D. Unavailable decisions are left
 * unmade (`Other` + pending review, batch `degraded`). There is no rule-based
 * fallback, and none may be added (AGENTS.md rule 9).
 */
export function createDecisionLayer(deps: Deps) {
  const { config, logger } = deps;
  const client =
    deps.client ??
    (config.configured
      ? createJevClient({ apiKey: config.apiKey, model: config.model, timeoutMs: config.timeoutMs })
      : undefined);
  const cache = deps.cache ?? createJevCache();
  const telemetry = deps.telemetry ?? createTelemetry();
  const breaker =
    deps.breaker ??
    (config.configured ? createBreaker({ monthlyBudgetUsd: config.monthlyBudgetUsd }) : undefined);

  async function decide(request: DecideRequest): Promise<DecideResult> {
    if (!config.configured || !client || !breaker) {
      throw new JevUnavailableError('unconfigured', 0);
    }

    const hash = request.cacheKey
      ? cacheKey(config.model, config.questionSetVersion, {}, { cacheKey: request.cacheKey })
      : cacheKey(config.model, config.questionSetVersion, request.questions, request.state);
    const cached = await cache.get(hash);
    if (cached) return { answers: cached, fromCache: true, costUsd: 0 };

    breaker.assertClosed();
    let result;
    try {
      result = await client.ask(request.questions, request.state);
    } catch (err) {
      if (err instanceof JevUnavailableError) breaker.recordFailure();
      throw err;
    }
    breaker.recordSuccess(result.usage.costUsd);

    // Bookkeeping must never turn a good answer into a failed decision.
    await Promise.all([
      cache.set(hash, config.questionSetVersion, result.answers, result.usage),
      telemetry.record({
        source: request.source,
        questionIds: Object.keys(request.questions),
        state: request.state,
        answers: result.answers,
        latencyMs: result.latencyMs,
        usage: result.usage,
      }),
    ]).catch((err: unknown) => {
      logger.warn(
        { err: err instanceof Error ? err.message : 'unknown' },
        'jev bookkeeping failed',
      );
    });

    return { answers: result.answers, fromCache: false, costUsd: result.usage.costUsd };
  }

  const record = (stats: DecisionStats, result: DecideResult) => {
    stats.calls += result.fromCache ? 0 : 1;
    stats.cacheHits += result.fromCache ? 1 : 0;
    stats.costUsd += result.costUsd;
  };

  return {
    breakerStatus(): BreakerStatus {
      return breaker && client ? breaker.status() : 'unconfigured';
    },

    /** Restores this month's spend into the breaker after a restart. */
    async init(): Promise<void> {
      if (breaker) breaker.seedSpend(await telemetry.monthSpendUsd());
    },

    decide,

    /**
     * D1 — which column is which. Sample rows are masked before they leave
     * (DECISIONS.md A8). `unavailable` sends the batch to user confirmation.
     */
    async mapColumns(input: {
      headers: readonly string[];
      sampleRows: readonly (readonly string[])[];
      fingerprint: string;
    }): Promise<MappingDecision> {
      const stats = newStats();
      let result: DecideResult;
      try {
        result = await decide({
          source: 'job',
          questions: mappingQuestions(input.headers),
          state: {
            headers: [...input.headers],
            sampleRows: input.sampleRows.map((row) => row.map(maskSampleCell)),
          },
          cacheKey: `d1:${input.fingerprint}`,
        });
      } catch (err) {
        if (!isUnavailable(err)) throw err;
        logger.warn({ reason: err.name }, 'D1 mapping unavailable');
        return { status: 'unavailable', stats: { ...stats, degraded: true } };
      }
      record(stats, result);

      const suggestion: Partial<Record<MappingField, string>> = {};
      const confidence: Partial<Record<MappingField, number>> = {};
      for (const field of MAPPING_FIELDS) {
        const answer = result.answers[`map_${field}`];
        if (answer?.type !== 'choice') {
          return { status: 'unavailable', stats: { ...stats, degraded: true } };
        }
        confidence[field] = answer.confidence;
        if (answer.choice !== NO_COLUMN && input.headers.includes(answer.choice)) {
          suggestion[field] = answer.choice;
        }
      }
      return {
        status: 'answered',
        suggestion,
        confidence,
        band: mappingBand(Object.values(confidence)),
        stats,
      };
    },

    /**
     * D2/D3/D4 fan-out: one call per chunk of up to 100 rows (§7). A chunk whose
     * call fails leaves its rows unmade — `Other` + review, structural kind, own
     * merchant key — and marks the stats `degraded`. No rule ever fills the gap.
     */
    async categorizeRows(
      rows: readonly RowInput[],
      context: CategorizeContext,
    ): Promise<{ decisions: RowDecision[]; stats: DecisionStats }> {
      const stats = newStats();
      const decisions: RowDecision[] = [];
      const existing = context.existingMerchantKeys.slice(0, 20);

      for (let start = 0; start < rows.length; start += BATCHING.rowsPerCall) {
        const chunk = rows.slice(start, start + BATCHING.rowsPerCall);
        let result: DecideResult;
        try {
          result = await decide({
            source: 'job',
            questions: rowQuestions(chunk.length, existing),
            state: {
              transactions: chunk.map((r) => ({
                description: r.description,
                kindLabel: kindLabel(r.structuralKind),
              })),
              existingMerchantKeys: [...existing],
              examples: context.examples
                .slice(0, 3)
                .map((e) => ({ description: e.description, category: e.category })),
              hasDebitCreditColumns: context.hasDebitCreditColumns,
            },
          });
        } catch (err) {
          if (!isUnavailable(err)) throw err;
          logger.warn({ reason: err.name, rows: chunk.length }, 'categorisation unavailable');
          stats.degraded = true;
          decisions.push(...chunk.map(unmade));
          continue;
        }
        record(stats, result);
        chunk.forEach((row, i) => {
          const ids = rowQuestionIds(i);
          decisions.push({
            category: applyCategory(result.answers[ids.category]),
            kind: applyKind(row.structuralKind, result.answers[ids.kind]),
            merchantKey: applyMerchant(result.answers[ids.merchant], existing, row.ownMerchantKey),
          });
        });
      }
      return { decisions, stats };
    },

    /**
     * D5 — one call rates every budget (plan §2). A null entry means no fresh
     * label (unavailable or below the D5 cutoff): the caller keeps the last one.
     */
    async scoreBudgets(
      budgets: readonly BudgetInput[],
    ): Promise<{ decisions: (SeverityAction<SeverityLabel> | null)[]; stats: DecisionStats }> {
      const stats = newStats();
      if (budgets.length === 0) return { decisions: [], stats };
      let result: DecideResult;
      try {
        result = await decide({
          source: 'app',
          questions: budgetQuestions(budgets.length),
          state: { budgets: budgets.map(budgetState) },
        });
      } catch (err) {
        if (!isUnavailable(err)) throw err;
        logger.warn({ reason: err.name, budgets: budgets.length }, 'budget severity unavailable');
        return { decisions: budgets.map(() => null), stats: { ...stats, degraded: true } };
      }
      record(stats, result);
      return {
        decisions: budgets.map((_, i) => {
          const ids = budgetQuestionIds(i);
          return applySeverity(
            result.answers[ids.severity],
            result.answers[ids.willExceed],
            SEVERITY_LABELS,
            SEVERITY_CRITERIA,
          );
        }),
        stats,
      };
    },

    /**
     * D7 — one call for a batch's near-duplicate candidates. A null entry means
     * not judged a duplicate (or no answer); `unavailable` means the check must
     * be retried later — no pair is ever flagged or dismissed without Jev.
     */
    async checkDuplicates(
      checks: readonly DuplicateCheckInput[],
    ): Promise<{ matches: (number | null)[]; unavailable: boolean; stats: DecisionStats }> {
      const stats = newStats();
      if (checks.length === 0) return { matches: [], unavailable: false, stats };
      let result: DecideResult;
      try {
        result = await decide({
          source: 'job',
          questions: duplicateQuestions(checks.map((c) => c.candidates.length)),
          state: {
            duplicateChecks: checks.map((c) => ({
              description: c.description,
              candidates: c.candidates.map((k) => ({
                description: k.description,
                gap: gapText(k.dayGap),
              })),
            })),
          },
        });
      } catch (err) {
        if (!isUnavailable(err)) throw err;
        logger.warn({ reason: err.name, checks: checks.length }, 'duplicate check unavailable');
        return {
          matches: checks.map(() => null),
          unavailable: true,
          stats: { ...stats, degraded: true },
        };
      }
      record(stats, result);
      return {
        matches: checks.map((c, i) =>
          applyDuplicate(result.answers[duplicateQuestionId(i)], c.candidates.length),
        ),
        unavailable: false,
        stats,
      };
    },

    /** D6 — one call per user (cached by its day-bucketed state) for all flagged bills. */
    async surfaceReminders(
      reminders: readonly ReminderInput[],
    ): Promise<{ decisions: (ReminderAction<ReminderPriority> | null)[]; stats: DecisionStats }> {
      const stats = newStats();
      if (reminders.length === 0) return { decisions: [], stats };
      let result: DecideResult;
      try {
        result = await decide({
          source: 'app',
          questions: reminderQuestions(reminders.length),
          state: { reminders: reminders.map(reminderState) },
        });
      } catch (err) {
        if (!isUnavailable(err)) throw err;
        logger.warn({ reason: err.name, reminders: reminders.length }, 'reminders unavailable');
        return { decisions: reminders.map(() => null), stats: { ...stats, degraded: true } };
      }
      record(stats, result);
      return {
        decisions: reminders.map((_, i) => {
          const ids = reminderQuestionIds(i);
          return applyReminder(
            result.answers[ids.dueSoon],
            result.answers[ids.priority],
            REMINDER_PRIORITIES,
            PRIORITY_CRITERIA,
          );
        }),
        stats,
      };
    },
  };
}

export type DecisionLayer = ReturnType<typeof createDecisionLayer>;
