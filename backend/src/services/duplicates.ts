import type { Types } from 'mongoose';

import type { Logger } from '../config/logger.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { DAY_MS, daysBetween } from './calendar.js';
import type { DecisionLayer } from './jev/decisionLayer.js';

/**
 * Near-duplicate sweep after each batch (§3 flow B, decision 18, plan D7).
 * Candidate pairs are found here (Tier A): same user, same amount, dated
 * within two days, different text, from an earlier upload. Whether they are the
 * same payment is D7's call; only a confident "yes" opens a `duplicate` review
 * item for the user to keep or delete. Exact duplicates never get here — the
 * dedupe hash already skipped them.
 */
const WINDOW_DAYS = 2;
const CANDIDATES_PER_ROW = 3;
/** Bounds one batch's D7 call (cost); larger overlaps are checked in the first rows only. */
const CHECKS_PER_BATCH = 50;

export function createDuplicateService(deps: {
  decisionLayer: Pick<DecisionLayer, 'checkDuplicates'>;
  logger: Logger;
}) {
  return {
    /** Returns the number of review items opened. Marks the batch pending when Jev is unavailable. */
    async checkBatch(batchId: Types.ObjectId): Promise<number> {
      const rows = await Transaction.find({ batchId }).sort({ date: 1, _id: 1 }).lean();
      const first = rows[0];
      const last = rows.at(-1);
      if (!first || !last) return 0;

      // One query for every possible candidate of the whole batch, grouped by amount here.
      const pool = await Transaction.find({
        userId: first.userId,
        batchId: { $ne: batchId },
        amountMinor: { $in: [...new Set(rows.map((r) => r.amountMinor))] },
        date: {
          $gte: new Date(first.date.getTime() - WINDOW_DAYS * DAY_MS),
          $lte: new Date(last.date.getTime() + WINDOW_DAYS * DAY_MS),
        },
      })
        .sort({ date: 1, _id: 1 })
        .lean();
      const byAmount = new Map<number, typeof pool>();
      for (const t of pool)
        byAmount.set(t.amountMinor, [...(byAmount.get(t.amountMinor) ?? []), t]);

      const alreadyAsked = new Set(
        (
          await ReviewItem.find(
            { transactionId: { $in: rows.map((r) => r._id) }, type: 'duplicate' },
            { transactionId: 1 },
          ).lean()
        ).map((r) => String(r.transactionId)),
      );

      const checks = [];
      for (const row of rows) {
        if (checks.length >= CHECKS_PER_BATCH) break;
        if (alreadyAsked.has(String(row._id))) continue;
        const candidates = (byAmount.get(row.amountMinor) ?? [])
          .filter(
            (c) =>
              c.dedupeHash !== row.dedupeHash &&
              Math.abs(daysBetween(row.date, c.date)) <= WINDOW_DAYS,
          )
          .slice(0, CANDIDATES_PER_ROW);
        if (candidates.length > 0) checks.push({ row, candidates });
      }
      if (checks.length === 0) {
        await UploadBatch.updateOne({ _id: batchId }, { $set: { duplicateCheckPending: false } });
        return 0;
      }

      const { matches, unavailable, stats } = await deps.decisionLayer.checkDuplicates(
        checks.map(({ row, candidates }) => ({
          description: row.description,
          candidates: candidates.map((c) => ({
            description: c.description,
            dayGap: Math.abs(daysBetween(row.date, c.date)),
          })),
        })),
      );
      const inc = {
        'decisionStats.calls': stats.calls,
        'decisionStats.cacheHits': stats.cacheHits,
        'decisionStats.costUsd': stats.costUsd,
      };
      if (unavailable) {
        await UploadBatch.updateOne(
          { _id: batchId },
          { $set: { duplicateCheckPending: true }, $inc: inc },
        );
        return 0;
      }

      let opened = 0;
      for (const [i, { row, candidates }] of checks.entries()) {
        const index = matches[i];
        const match = index === null || index === undefined ? undefined : candidates[index];
        if (!match) continue;
        await ReviewItem.create({
          userId: row.userId,
          type: 'duplicate',
          transactionId: row._id,
          batchId,
          reason: 'NEAR_DUPLICATE',
          candidates: [{ value: String(match._id) }],
        });
        await Transaction.updateOne({ _id: row._id }, { $set: { reviewStatus: 'pending' } });
        opened += 1;
      }
      const reviewCount = await ReviewItem.countDocuments({ batchId, status: 'pending' });
      await UploadBatch.updateOne(
        { _id: batchId },
        {
          $set: { duplicateCheckPending: false, 'decisionStats.reviewCount': reviewCount },
          $inc: inc,
        },
      );
      if (opened > 0)
        deps.logger.info({ batchId: String(batchId), opened }, 'near-duplicates flagged');
      return opened;
    },
  };
}

export type DuplicateService = ReturnType<typeof createDuplicateService>;
