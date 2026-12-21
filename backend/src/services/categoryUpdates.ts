import type { Types } from 'mongoose';

import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import type { CategoryAction } from './jev/policy.js';

interface RowRef {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  batchId: Types.ObjectId;
}

/**
 * Writes a Jev category decision onto an existing row and keeps its review item
 * in step: a confident answer resolves any pending category item (`by: 'jev'`),
 * a medium/low one leaves (or opens) a pending item with the new reason.
 *
 * `guard` narrows the update so it only lands while the row is still eligible —
 * a user's own category is never overwritten. Returns false when it did not land.
 */
export async function applyJevCategory(
  row: RowRef,
  action: CategoryAction,
  guard: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Promise<boolean> {
  const updated = await Transaction.updateOne(
    { _id: row._id, categorySource: { $ne: 'user' }, ...guard },
    {
      $set: {
        ...extra,
        category: action.category,
        categorySource: 'jev',
        jevCategory: action.category,
        categoryConfidence: action.confidence,
        reviewStatus: action.review ? 'pending' : 'none',
      },
    },
  );
  if (updated.modifiedCount === 0) return false;

  const open = { transactionId: row._id, type: 'category', status: 'pending' } as const;
  if (action.review) {
    await ReviewItem.updateOne(
      open,
      {
        $set: {
          reason: action.review,
          confidence: action.confidence,
          candidates: action.candidates,
        },
        $setOnInsert: { userId: row.userId, batchId: row.batchId },
      },
      { upsert: true },
    );
  } else {
    await ReviewItem.updateMany(open, {
      $set: {
        status: 'resolved',
        confidence: action.confidence,
        resolution: { value: action.category, by: 'jev', at: new Date() },
      },
    });
  }
  return true;
}
