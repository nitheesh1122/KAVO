import {
  type ApplySimilarResult,
  type Category,
  CATEGORIES,
  type TransactionListQuery,
  type TransactionView,
  type UpdateTransactionRequest,
} from '@kavo/shared';
import { isValidObjectId, type Types } from 'mongoose';

import type { Logger } from '../config/logger.js';
import { AppError } from '../errors.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { loadCategorizeContext } from './categorizeContext.js';
import { applyJevCategory } from './categoryUpdates.js';
import { mapWithConcurrency } from './concurrency.js';
import type { DecisionLayer } from './jev/decisionLayer.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'Transaction not found');

/** How many same-merchant rows one "apply to similar" may re-ask (bounded cost). */
const APPLY_SIMILAR_LIMIT = 200;

type TxnDoc = Awaited<ReturnType<typeof findOwned>>;

/** Ownership guard: a foreign or malformed id is indistinguishable from a missing one (§9.2). */
async function findOwned(userId: string, id: string) {
  if (!isValidObjectId(id)) throw notFound();
  const txn = await Transaction.findOne({ _id: id, userId });
  if (!txn) throw notFound();
  return txn;
}

interface LeanTxn {
  _id: Types.ObjectId;
  userId?: Types.ObjectId;
  batchId: Types.ObjectId;
  date: Date;
  description: string;
  merchantKey: string;
  amountMinor: number;
  kind: TransactionView['kind'];
  category: string;
  categorySource: TransactionView['categorySource'];
  categoryConfidence?: number | null;
  reviewStatus: TransactionView['reviewStatus'];
  isRecurringFlag?: boolean;
  recurringDueDate?: Date | null;
}

interface LeanReview {
  _id: Types.ObjectId;
  transactionId?: Types.ObjectId | null;
  reason: string;
  confidence?: number | null;
  candidates: { value: string; probability?: number | null }[];
}

function toView(
  t: LeanTxn,
  review?: LeanReview,
  duplicateOf: TransactionView['duplicateOf'] = null,
): TransactionView {
  return {
    id: String(t._id),
    batchId: String(t.batchId),
    date: t.date.toISOString(),
    description: t.description,
    merchantKey: t.merchantKey,
    amountMinor: t.amountMinor,
    kind: t.kind,
    category: t.category,
    categorySource: t.categorySource,
    categoryConfidence: t.categoryConfidence ?? null,
    reviewStatus: t.reviewStatus,
    isRecurringFlag: t.isRecurringFlag ?? false,
    recurringDueDate: t.recurringDueDate?.toISOString() ?? null,
    review:
      t.reviewStatus === 'pending' && review
        ? {
            id: String(review._id),
            reason: review.reason,
            confidence: review.confidence ?? null,
            candidates: review.candidates.map((c) => ({
              value: c.value,
              probability: c.probability ?? 0,
            })),
          }
        : null,
    duplicateOf: t.reviewStatus === 'pending' ? duplicateOf : null,
  };
}

async function withReviews(rows: LeanTxn[]): Promise<TransactionView[]> {
  const pendingIds = rows.filter((r) => r.reviewStatus === 'pending').map((r) => r._id);
  const reviews =
    pendingIds.length === 0
      ? []
      : await ReviewItem.find({ transactionId: { $in: pendingIds }, status: 'pending' }).lean();
  // Category questions and near-duplicate questions are shown separately.
  const byTxn = new Map(
    reviews
      .filter((r) => r.type === 'category')
      .map((r) => [String(r.transactionId), r as LeanReview]),
  );
  const dupes = reviews.filter((r) => r.type === 'duplicate');
  const owner = rows[0]?.userId;
  const otherIds = dupes
    .map((d) => d.candidates[0]?.value)
    .filter((id): id is string => typeof id === 'string' && isValidObjectId(id));
  const others =
    owner && otherIds.length > 0
      ? await Transaction.find({ _id: { $in: otherIds }, userId: owner }).lean()
      : [];
  const otherById = new Map(others.map((o) => [String(o._id), o]));
  const dupByTxn = new Map(
    dupes.map((d) => {
      const other = otherById.get(d.candidates[0]?.value ?? '');
      return [
        String(d.transactionId),
        {
          reviewId: String(d._id),
          id: other ? String(other._id) : null,
          date: other?.date.toISOString() ?? null,
          description: other?.description ?? null,
        },
      ];
    }),
  );
  return rows.map((r) => toView(r, byTxn.get(String(r._id)), dupByTxn.get(String(r._id)) ?? null));
}

/** Opaque cursor over the list order (date desc, _id desc). */
function encodeCursor(t: { date: Date; _id: Types.ObjectId }): string {
  return Buffer.from(`${t.date.toISOString()}|${String(t._id)}`).toString('base64url');
}

function decodeCursor(cursor: string): { date: Date; id: string } {
  const [iso = '', id = ''] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const date = new Date(iso);
  if (Number.isNaN(date.getTime()) || !isValidObjectId(id)) {
    throw new AppError('VALIDATION_FAILED', 400, 'Invalid cursor');
  }
  return { date, id };
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Marks a row's category as the user's own (§7 user authority) and resolves its
 * open category review item. Used by `PATCH` and by review resolution.
 */
export async function setUserCategory(txn: TxnDoc, category: Category): Promise<void> {
  txn.category = category;
  txn.categorySource = 'user';
  txn.categoryConfidence = null;
  await ReviewItem.updateMany(
    { transactionId: txn._id, type: 'category', status: 'pending' },
    { $set: { status: 'resolved', resolution: { value: category, by: 'user', at: new Date() } } },
  );
  // Still pending only while another question (for example a near-duplicate) is open.
  if (txn.reviewStatus === 'pending') {
    const stillOpen = await ReviewItem.exists({ transactionId: txn._id, status: 'pending' });
    if (!stillOpen) txn.reviewStatus = 'resolved';
  }
  await txn.save();
}

export function createTransactionService(deps: {
  decisionLayer: Pick<DecisionLayer, 'categorizeRows'>;
  logger: Logger;
}) {
  const { decisionLayer, logger } = deps;

  return {
    async list(userId: string, query: TransactionListQuery) {
      const filter: Record<string, unknown> = { userId };
      const date: Record<string, Date> = {};
      if (query.from) date.$gte = new Date(`${query.from}T00:00:00.000Z`);
      if (query.to) date.$lte = new Date(`${query.to}T00:00:00.000Z`);
      if (query.from ?? query.to) filter.date = date;
      if (query.category) filter.category = query.category;
      if (query.kind) filter.kind = query.kind;
      if (query.review) filter.reviewStatus = 'pending';
      if (query.q) filter.description = { $regex: escapeRegex(query.q), $options: 'i' };
      if (query.cursor) {
        const c = decodeCursor(query.cursor);
        filter.$or = [{ date: { $lt: c.date } }, { date: c.date, _id: { $lt: c.id } }];
      }

      const [docs, pendingReview] = await Promise.all([
        Transaction.find(filter)
          .sort({ date: -1, _id: -1 })
          .limit(query.limit + 1)
          .lean(),
        Transaction.countDocuments({ userId, reviewStatus: 'pending' }),
      ]);
      const page = docs.slice(0, query.limit) as LeanTxn[];
      const last = page.at(-1);
      return {
        items: await withReviews(page),
        nextCursor: docs.length > query.limit && last ? encodeCursor(last) : null,
        pendingReview,
      };
    },

    async get(userId: string, id: string): Promise<TransactionView> {
      const txn = await findOwned(userId, id);
      const [view] = await withReviews([txn.toObject() as LeanTxn]);
      if (!view) throw notFound();
      return view;
    },

    async update(
      userId: string,
      id: string,
      patch: UpdateTransactionRequest,
    ): Promise<TransactionView> {
      const txn = await findOwned(userId, id);
      if (patch.amountMinor !== undefined) {
        // The sign is the structural direction (§5); a transfer stays a transfer.
        txn.amountMinor = patch.amountMinor;
        if (txn.kind !== 'transfer') txn.kind = patch.amountMinor > 0 ? 'income' : 'expense';
      }
      // Reminder fields (Phase D): flagging needs a due date (checked by the schema);
      // unflagging clears it.
      if (patch.isRecurringFlag !== undefined) txn.isRecurringFlag = patch.isRecurringFlag;
      if (patch.recurringDueDate !== undefined) {
        txn.recurringDueDate = patch.recurringDueDate
          ? new Date(`${patch.recurringDueDate}T00:00:00.000Z`)
          : null;
      }
      if (patch.isRecurringFlag === false) txn.recurringDueDate = null;
      if (txn.isRecurringFlag && !txn.recurringDueDate) {
        throw new AppError('VALIDATION_FAILED', 400, 'Choose the date this bill is next due', {
          fields: [{ path: 'recurringDueDate', message: 'Choose the date this bill is next due' }],
        });
      }
      if (patch.category !== undefined) {
        await setUserCategory(txn, patch.category);
      } else {
        await txn.save();
      }
      return this.get(userId, id);
    },

    async remove(userId: string, id: string): Promise<void> {
      const txn = await findOwned(userId, id);
      await ReviewItem.deleteMany({ transactionId: txn._id });
      await txn.deleteOne();
    },

    /**
     * §3 flow C: re-asks D2 for the user's other rows from the same merchant,
     * with this correction as the leading example. Only Jev decides the new
     * categories; rows the user set themselves are never touched.
     */
    async applySimilar(userId: string, id: string): Promise<ApplySimilarResult> {
      const source = await findOwned(userId, id);
      if (source.categorySource !== 'user') {
        throw new AppError(
          'VALIDATION_FAILED',
          409,
          'Choose a category for this transaction first',
        );
      }
      const rows = await Transaction.find({
        userId,
        merchantKey: source.merchantKey,
        _id: { $ne: source._id },
        categorySource: { $ne: 'user' },
      })
        .sort({ date: -1 })
        .limit(APPLY_SIMILAR_LIMIT)
        .lean();
      if (rows.length === 0) return { affected: 0, considered: 0, degraded: false };

      const batch = await UploadBatch.findById(source.batchId, { columnMapping: 1 }).lean();
      const mapping = (batch?.columnMapping ?? {}) as Record<string, string | undefined>;
      const context = await loadCategorizeContext(
        source.userId,
        Boolean(mapping.debit ?? mapping.credit),
      );
      const correction = { description: source.description, category: source.category };
      const { decisions, stats } = await decisionLayer.categorizeRows(
        rows.map((r) => ({
          description: r.description,
          structuralKind: r.amountMinor > 0 ? 'income' : 'expense',
          ownMerchantKey: r.merchantKey,
        })),
        {
          ...context,
          examples: [
            correction,
            ...context.examples.filter((e) => e.description !== correction.description),
          ].slice(0, 3),
        },
      );

      // PERF-4: independent per-row writes, a bounded number in flight at once.
      const answeredRows = rows.flatMap((row, i) => {
        const action = decisions[i]?.category;
        return action && action.review !== 'JEV_UNAVAILABLE' ? [{ row, action }] : [];
      });
      const landed = await mapWithConcurrency(answeredRows, 16, ({ row, action }) =>
        applyJevCategory(row, action, {}),
      );
      const answered = answeredRows.length;
      const affected = answeredRows.filter(
        ({ row, action }, i) => landed[i] && action.category !== row.category,
      ).length;
      if (stats.degraded) logger.warn({ rows: rows.length }, 'apply-similar partly unavailable');
      return { affected, considered: rows.length, degraded: answered === 0 && stats.degraded };
    },
  };
}

export type TransactionService = ReturnType<typeof createTransactionService>;

/** Narrowing for review resolution: a value must be one of the v1 categories. */
export const isCategory = (value: string): value is Category =>
  (CATEGORIES as readonly string[]).includes(value);
