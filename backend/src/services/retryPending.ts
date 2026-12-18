import { Types } from 'mongoose';

import type { Logger } from '../config/logger.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { loadCategorizeContext } from './categorizeContext.js';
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
 * §10.1 retry job: re-asks D2–D4 for rows the upload left undecided because Jev
 * was unavailable. A user edit in the meantime always wins (updates match only
 * rows still undecided), and a row Jev still cannot decide simply stays in
 * review — there is no fallback (AGENTS.md rule 9).
 */
export function createRetryService(deps: {
  decisionLayer: Pick<DecisionLayer, 'categorizeRows' | 'breakerStatus'>;
  logger: Logger;
  /** Rows handled per run, oldest first, so one run's cost stays bounded. */
  maxRowsPerRun?: number;
}) {
  const { decisionLayer, logger } = deps;
  const maxRows = deps.maxRowsPerRun ?? 500;

  /** Recomputes a batch's review count and degraded flag from what is stored now. */
  async function refreshBatch(
    batchId: Types.ObjectId,
    calls: number,
    cacheHits: number,
    cost: number,
  ) {
    const [reviewCount, undecided] = await Promise.all([
      ReviewItem.countDocuments({ batchId, status: 'pending' }),
      Transaction.exists({ batchId, ...UNDECIDED }),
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

    const rows = await Transaction.find(UNDECIDED)
      .sort({ createdAt: 1, _id: 1 })
      .limit(maxRows)
      .select({ userId: 1, batchId: 1, description: 1, amountMinor: 1, merchantKey: 1 })
      .lean();

    // One categorisation call set per batch: rows share an owner and a file layout.
    const byBatch = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = String(row.batchId);
      byBatch.set(key, [...(byBatch.get(key) ?? []), row]);
    }

    const result: RetryResult = { attempted: rows.length, decided: 0, stillPending: 0 };
    for (const [batchKey, group] of byBatch) {
      const first = group[0];
      if (!first) continue;
      const batch = await UploadBatch.findById(batchKey, { columnMapping: 1 }).lean();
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

      const now = new Date();
      for (const [i, row] of group.entries()) {
        const decision = decisions[i];
        if (!decision || decision.category.review === 'JEV_UNAVAILABLE') {
          result.stillPending += 1;
          continue;
        }
        const { category } = decision;
        const updated = await Transaction.updateOne(
          { _id: row._id, ...UNDECIDED },
          {
            $set: {
              category: category.category,
              categorySource: 'jev',
              categoryConfidence: category.confidence,
              kind: decision.kind,
              merchantKey: decision.merchantKey,
              reviewStatus: category.review ? 'pending' : 'none',
            },
          },
        );
        if (updated.modifiedCount === 0) continue; // the user got there first
        result.decided += 1;

        const open = {
          transactionId: row._id,
          status: 'pending',
          reason: 'JEV_UNAVAILABLE',
        } as const;
        if (category.review) {
          await ReviewItem.updateMany(open, {
            $set: {
              reason: category.review,
              confidence: category.confidence,
              candidates: category.candidates,
            },
          });
        } else {
          await ReviewItem.updateMany(open, {
            $set: {
              status: 'resolved',
              confidence: category.confidence,
              resolution: { value: category.category, by: 'jev', at: now },
            },
          });
        }
      }
      await refreshBatch(new Types.ObjectId(batchKey), stats.calls, stats.cacheHits, stats.costUsd);
    }

    if (result.attempted > 0) logger.info({ ...result }, 'retried undecided transactions');
    return result;
  }

  return { runOnce };
}

export type RetryService = ReturnType<typeof createRetryService>;
