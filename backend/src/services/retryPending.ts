import { Types } from 'mongoose';

import type { Logger } from '../config/logger.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { loadCategorizeContext } from './categorizeContext.js';
import { applyJevCategory } from './categoryUpdates.js';
import { groupBy, mapWithConcurrency } from './concurrency.js';
import { createDuplicateService } from './duplicates.js';
import type { DecisionLayer } from './jev/decisionLayer.js';

export interface RetryResult {
  /** Undecided rows sent to the decision layer this run. */
  attempted: number;
  /** Rows that now carry a Jev decision. */
  decided: number;
  /** Rows Jev still could not decide (they stay `Other` + pending review). */
  stillPending: number;
  /** Set when the run did nothing because the decision layer is not usable. */
  skipped?: 'unconfigured' | 'breaker_open';
}

/** Rows awaiting a decision that was never made (A13): imported, uncategorised, pending. */
const UNDECIDED = { categorySource: 'import', reviewStatus: 'pending' } as const;

/**
 * REL-1 (DECISIONS.md A26): a row that comes back undecided again waits longer
 * before the next try — 15 min, 30 min, 1 h … capped at a day — so rows that can
 * never be decided (a refusal, a withheld description) cannot hold the front of
 * the oldest-first queue for everyone. They stay `Other` + pending review for the
 * user, as before; nothing is discarded.
 */
export const RETRY_BACKOFF = { baseMs: 15 * 60_000, maxMs: 24 * 60 * 60_000 } as const;

export function nextDecisionDelayMs(attempts: number): number {
  return Math.min(RETRY_BACKOFF.baseMs * 2 ** Math.max(0, attempts - 1), RETRY_BACKOFF.maxMs);
}

/** Per-row writes in flight at once (PERF-4). */
const WRITE_CONCURRENCY = 16;

/**
 * §10.1 retry job: re-asks D2–D4 for rows the upload left undecided because Jev
 * was unavailable. A user edit in the meantime always wins (updates match only
 * rows still undecided), and a row Jev still cannot decide simply stays in
 * review — there is no fallback (AGENTS.md rule 9).
 */
export function createRetryService(deps: {
  decisionLayer: Pick<DecisionLayer, 'categorizeRows' | 'breakerStatus' | 'checkDuplicates'>;
  logger: Logger;
  /** Rows handled per run, oldest first, so one run's cost stays bounded. */
  maxRowsPerRun?: number;
  now?: () => Date;
}) {
  const { decisionLayer, logger } = deps;
  const now = deps.now ?? (() => new Date());
  const maxRows = deps.maxRowsPerRun ?? 500;
  const duplicates = createDuplicateService({ decisionLayer, logger });

  /** Recomputes a batch's review count and degraded flag from what is stored now. */
  async function refreshBatch(
    userId: Types.ObjectId,
    batchId: Types.ObjectId,
    calls: number,
    cacheHits: number,
    cost: number,
  ) {
    const [reviewCount, undecided] = await Promise.all([
      ReviewItem.countDocuments({ batchId, status: 'pending' }),
      Transaction.exists({ userId, batchId, ...UNDECIDED }),
    ]);
    await UploadBatch.updateOne(
      { _id: batchId },
      {
        $set: {
          'decisionStats.reviewCount': reviewCount,
          'decisionStats.degraded': Boolean(undecided),
        },
        $inc: {
          'decisionStats.calls': calls,
          'decisionStats.cacheHits': cacheHits,
          'decisionStats.costUsd': cost,
        },
      },
    );
  }

  async function runOnce(): Promise<RetryResult> {
    const status = decisionLayer.breakerStatus();
    if (status !== 'closed') {
      return {
        attempted: 0,
        decided: 0,
        stillPending: 0,
        skipped: status === 'open' ? 'breaker_open' : 'unconfigured',
      };
    }

    const startedAt = now();
    const rows = await Transaction.find({
      ...UNDECIDED,
      // Rows that are backing off are skipped; rows never retried have no date yet.
      nextDecisionAt: { $not: { $gt: startedAt } },
    })
      .sort({ createdAt: 1, _id: 1 })
      .limit(maxRows)
      .select({
        userId: 1,
        batchId: 1,
        description: 1,
        amountMinor: 1,
        merchantKey: 1,
        decisionAttempts: 1,
      })
      .lean();

    // One categorisation call set per batch: rows share an owner and a file layout.
    const byBatch = groupBy(rows, (row) => String(row.batchId));

    const result: RetryResult = { attempted: rows.length, decided: 0, stillPending: 0 };
    for (const [batchKey, group] of byBatch) {
      const first = group[0];
      if (!first) continue;
      const batch = await UploadBatch.findOne(
        { _id: batchKey, userId: first.userId },
        { columnMapping: 1 },
      ).lean();
      const mapping = (batch?.columnMapping ?? {}) as Record<string, string | undefined>;
      const { decisions, stats } = await decisionLayer.categorizeRows(
        group.map((row) => ({
          description: row.description,
          // Same structural reading the upload used: the sign of the stored amount.
          structuralKind: row.amountMinor > 0 ? 'income' : 'expense',
          ownMerchantKey: row.merchantKey,
        })),
        await loadCategorizeContext(first.userId, Boolean(mapping.debit ?? mapping.credit)),
      );

      const undecided: typeof group = [];
      const toApply: {
        row: (typeof group)[number];
        decision: NonNullable<(typeof decisions)[number]>;
      }[] = [];
      group.forEach((row, i) => {
        const decision = decisions[i];
        if (!decision || decision.category.review === 'JEV_UNAVAILABLE') undecided.push(row);
        else toApply.push({ row, decision });
      });

      const landed = await mapWithConcurrency(toApply, WRITE_CONCURRENCY, ({ row, decision }) =>
        applyJevCategory(row, decision.category, UNDECIDED, {
          kind: decision.kind,
          merchantKey: decision.merchantKey,
        }),
      );
      result.decided += landed.filter(Boolean).length; // otherwise the user got there first
      result.stillPending += undecided.length;

      if (undecided.length > 0) {
        await Transaction.bulkWrite(
          undecided.map((row) => {
            const attempts = (row.decisionAttempts ?? 0) + 1;
            return {
              updateOne: {
                filter: { _id: row._id, ...UNDECIDED },
                update: {
                  $set: {
                    decisionAttempts: attempts,
                    nextDecisionAt: new Date(startedAt.getTime() + nextDecisionDelayMs(attempts)),
                  },
                },
              },
            };
          }),
          { ordered: false },
        );
      }
      await refreshBatch(
        first.userId,
        new Types.ObjectId(batchKey),
        stats.calls,
        stats.cacheHits,
        stats.costUsd,
      );
    }

    if (result.attempted > 0) logger.info({ ...result }, 'retried undecided transactions');

    // Near-duplicate checks owed by batches imported while Jev was unavailable (D7).
    const owed = await UploadBatch.find({ duplicateCheckPending: true }, { _id: 1 })
      .sort({ _id: 1 })
      .limit(10)
      .lean();
    for (const batch of owed) await duplicates.checkBatch(batch._id);
    if (owed.length > 0) logger.info({ batches: owed.length }, 'ran owed duplicate checks');
    return result;
  }

  return { runOnce };
}

export type RetryService = ReturnType<typeof createRetryService>;
