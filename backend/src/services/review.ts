import type { ReviewItemView } from '@kavo/shared';
import { isValidObjectId, Types } from 'mongoose';

import { AppError } from '../errors.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { isCategory, setUserCategory } from './transactions.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'Review item not found');

async function findOwned(userId: string, id: string) {
  if (!isValidObjectId(id)) throw notFound();
  const item = await ReviewItem.findOne({ _id: id, userId });
  if (!item) throw notFound();
  return item;
}

const notPending = () =>
  new AppError('VALIDATION_FAILED', 409, 'This item has already been reviewed');

/** Marks a row reviewed once none of its review items is still open (`reviewStatus` mirrors them). */
async function settleRow(userId: string, transactionId: Types.ObjectId) {
  const stillOpen = await ReviewItem.exists({ transactionId, status: 'pending' });
  if (!stillOpen) {
    await Transaction.updateOne(
      { _id: transactionId, userId, reviewStatus: 'pending' },
      { $set: { reviewStatus: 'resolved' } },
    );
  }
}

/** The review queue (§5.6, decision 6): category, mapping and duplicate items. */
export function createReviewService() {
  return {
    async list(
      userId: string,
      query: {
        status: 'pending' | 'resolved' | 'dismissed';
        cursor?: string | undefined;
        limit: number;
      },
    ): Promise<{ items: ReviewItemView[]; nextCursor: string | null }> {
      const filter: Record<string, unknown> = { userId, status: query.status };
      if (query.cursor) {
        if (!isValidObjectId(query.cursor)) {
          throw new AppError('VALIDATION_FAILED', 400, 'Invalid cursor');
        }
        filter._id = { $lt: new Types.ObjectId(query.cursor) };
      }
      const docs = await ReviewItem.find(filter)
        .sort({ _id: -1 })
        .limit(query.limit + 1)
        .lean();
      const page = docs.slice(0, query.limit);
      const txnIds = page.map((d) => d.transactionId).filter((id): id is Types.ObjectId => !!id);
      const txns = await Transaction.find({ _id: { $in: txnIds }, userId }).lean();
      const byId = new Map(txns.map((t) => [String(t._id), t]));

      return {
        items: page.map((d) => {
          const t = d.transactionId ? byId.get(String(d.transactionId)) : undefined;
          return {
            id: String(d._id),
            type: d.type,
            status: d.status,
            reason: d.reason,
            confidence: d.confidence ?? null,
            candidates: d.candidates.map((c) => ({
              value: c.value,
              probability: c.probability ?? 0,
            })),
            createdAt: d.createdAt.toISOString(),
            transaction: t
              ? {
                  id: String(t._id),
                  date: t.date.toISOString(),
                  description: t.description,
                  amountMinor: t.amountMinor,
                  category: t.category,
                  categorySource: t.categorySource,
                }
              : null,
          };
        }),
        nextCursor: docs.length > query.limit ? String(page.at(-1)?._id) : null,
      };
    },

    /**
     * Category items take a category (the user's choice wins permanently);
     * duplicate items take `keep` or `delete`.
     */
    async resolve(userId: string, id: string, value: string): Promise<void> {
      const item = await findOwned(userId, id);
      if (item.status !== 'pending') throw notPending();

      if (item.type === 'category') {
        if (!isCategory(value)) {
          throw new AppError('CATEGORY_UNKNOWN', 400, 'Choose a category from the list');
        }
        const txn = await Transaction.findOne({ _id: item.transactionId, userId });
        if (!txn) throw notFound();
        await setUserCategory(txn, value);
        return;
      }

      if (item.type === 'duplicate') {
        if (value !== 'keep' && value !== 'delete') {
          throw new AppError('VALIDATION_FAILED', 400, 'Choose keep or delete');
        }
        item.status = 'resolved';
        item.resolution = { value, by: 'user', at: new Date() };
        await item.save();
        if (!item.transactionId) return;
        if (value === 'delete') {
          // The row goes, and with it any other open questions about it.
          await Transaction.deleteOne({ _id: item.transactionId, userId });
          await ReviewItem.deleteMany({ transactionId: item.transactionId, status: 'pending' });
        } else {
          await settleRow(userId, item.transactionId);
        }
        return;
      }
      item.status = 'resolved';
      item.resolution = { value, by: 'user', at: new Date() };
      await item.save();
    },

    /** "This is fine as it is": the item closes and the row keeps its category. */
    async dismiss(userId: string, id: string): Promise<void> {
      const item = await findOwned(userId, id);
      if (item.status !== 'pending') throw notPending();
      item.status = 'dismissed';
      await item.save();
      if (item.transactionId) await settleRow(userId, item.transactionId);
    },
  };
}

export type ReviewService = ReturnType<typeof createReviewService>;
