import { CATEGORIES } from '@kavo/shared';
import { model, Schema, type InferSchemaType } from 'mongoose';

export const KINDS = ['income', 'expense', 'transfer'] as const;
export const CATEGORY_SOURCES = ['jev', 'user', 'import'] as const;
export const REVIEW_STATUSES = ['none', 'pending', 'resolved'] as const;

/** §5.5 `transactions`. Money is signed integer paise; dates are UTC midnight. */
const transactionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    batchId: { type: Schema.Types.ObjectId, ref: 'UploadBatch', required: true },
    date: { type: Date, required: true },
    description: { type: String, required: true },
    merchantKey: { type: String, required: true },
    amountMinor: {
      type: Number,
      required: true,
      validate: { validator: Number.isSafeInteger, message: 'amountMinor must be integer paise' },
    },
    currency: { type: String, enum: ['INR'], required: true, default: 'INR' },
    kind: { type: String, enum: KINDS, required: true },
    category: { type: String, enum: CATEGORIES, required: true, default: 'Other' },
    categorySource: { type: String, enum: CATEGORY_SOURCES, required: true },
    categoryConfidence: { type: Number, min: 0, max: 1, default: null },
    /** The category Jev chose, kept when the user later changes it (correction-rate KPI). */
    jevCategory: { type: String, enum: [...CATEGORIES, null], default: null },
    reviewStatus: { type: String, enum: REVIEW_STATUSES, required: true, default: 'none' },
    dedupeHash: { type: String, required: true },
    isRecurringFlag: { type: Boolean, required: true, default: false },
    recurringDueDate: { type: Date, default: null },
    /**
     * Retry bookkeeping for undecided rows (REL-1, DECISIONS.md A26): how often the
     * retry job asked without getting a decision, and when it may ask again.
     */
    decisionAttempts: { type: Number, default: 0 },
    nextDecisionAt: { type: Date, default: null },
  },
  { timestamps: true, strict: 'throw' },
);

transactionSchema.index({ userId: 1, date: -1 });
transactionSchema.index({ userId: 1, category: 1, date: -1 });
transactionSchema.index({ userId: 1, reviewStatus: 1 });
transactionSchema.index({ userId: 1, merchantKey: 1 });
transactionSchema.index({ userId: 1, dedupeHash: 1 }, { unique: true });
transactionSchema.index({ userId: 1, kind: 1, date: -1 });
// PERF-1: rows of one upload (onboarding confirm screen, D7 sweep, retry bookkeeping).
transactionSchema.index({ userId: 1, batchId: 1 });
// PERF-1: the user's latest corrections, fed back as D2 examples.
transactionSchema.index({ userId: 1, categorySource: 1, updatedAt: -1 });
// PERF-1: the retry job's queue of undecided rows, oldest first, across all users.
transactionSchema.index(
  { createdAt: 1 },
  {
    name: 'undecided_queue',
    partialFilterExpression: { categorySource: 'import', reviewStatus: 'pending' },
  },
);
// PERF-1: the daily correction-rate KPI over Jev-decided rows.
transactionSchema.index(
  { createdAt: 1 },
  { name: 'jev_decided_by_created', partialFilterExpression: { jevCategory: { $type: 'string' } } },
);

export type TransactionAttrs = InferSchemaType<typeof transactionSchema>;
export const Transaction = model('Transaction', transactionSchema);
