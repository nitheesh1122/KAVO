import { z } from 'zod';

import { CATEGORIES } from '../constants/categories.js';

export const TRANSACTION_KINDS = ['income', 'expense', 'transfer'] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];
export const CATEGORY_SOURCES = ['jev', 'user', 'import'] as const;
export type CategorySource = (typeof CATEGORY_SOURCES)[number];

export const categorySchema = z.enum(CATEGORIES, { error: 'Choose a category from the list' });

/** Calendar day as `YYYY-MM-DD`; dates are stored at UTC midnight (§5). */
export const isoDaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date')
  // Round-trip check: JavaScript would otherwise roll 2026-02-30 over to 2 March.
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Use a real date');

/** `GET /transactions` filters (§6). Every filter also lives in the page URL. */
export const transactionListQuerySchema = z
  .object({
    from: isoDaySchema.optional(),
    to: isoDaySchema.optional(),
    category: categorySchema.optional(),
    kind: z.enum(TRANSACTION_KINDS).optional(),
    review: z.literal('pending').optional(),
    q: z.string().trim().min(1).max(100).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((f) => !f.from || !f.to || f.from <= f.to, {
    path: ['to'],
    message: 'The end date must be on or after the start date',
  });
export type TransactionListQuery = z.infer<typeof transactionListQuerySchema>;

/**
 * `PATCH /transactions/:id`. A category edit is the user's own and wins
 * permanently (§7). An amount edit keeps the signed-paise rule: non-zero integer.
 * Reminder fields arrive with Phase D.
 */
export const updateTransactionRequestSchema = z
  .strictObject({
    category: categorySchema.optional(),
    amountMinor: z
      .int('Enter a whole number of paise')
      .refine((n) => n !== 0 && Number.isSafeInteger(n), 'Enter an amount other than zero')
      .optional(),
    /** Monthly bill reminder (Phase D): flag on with a due date, or off. */
    isRecurringFlag: z.boolean().optional(),
    recurringDueDate: isoDaySchema.nullable().optional(),
  })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' })
  .refine((b) => b.isRecurringFlag !== true || typeof b.recurringDueDate === 'string', {
    path: ['recurringDueDate'],
    message: 'Choose the date this bill is next due',
  });
export type UpdateTransactionRequest = z.infer<typeof updateTransactionRequestSchema>;

export interface ReviewSummary {
  id: string;
  reason: string;
  confidence: number | null;
  candidates: { value: string; probability: number }[];
}

export interface TransactionView {
  id: string;
  batchId: string;
  date: string;
  description: string;
  merchantKey: string;
  amountMinor: number;
  kind: TransactionKind;
  category: string;
  categorySource: CategorySource;
  categoryConfidence: number | null;
  reviewStatus: 'none' | 'pending' | 'resolved';
  /** The open review item, when `reviewStatus` is `pending`. */
  review: ReviewSummary | null;
  isRecurringFlag: boolean;
  /** Next due date (UTC midnight ISO) of a flagged monthly bill. */
  recurringDueDate: string | null;
  /** Open near-duplicate question (D7): the earlier row this one may repeat. */
  duplicateOf: {
    reviewId: string;
    id: string | null;
    date: string | null;
    description: string | null;
  } | null;
}

export interface TransactionListMeta {
  nextCursor: string | null;
  /** All of the user's transactions waiting for review, regardless of filters. */
  pendingReview: number;
}

export interface ApplySimilarResult {
  /** Rows whose category changed. */
  affected: number;
  /** Rows with the same merchant that were asked about. */
  considered: number;
  /** True when Jev could not be reached; nothing was changed. */
  degraded: boolean;
}

/** `POST /review/:id/resolve`: a category name, or `keep`/`delete` for duplicates. */
export const resolveReviewRequestSchema = z.strictObject({
  value: z.string().trim().min(1).max(60),
});
export type ResolveReviewRequest = z.infer<typeof resolveReviewRequestSchema>;

export const reviewListQuerySchema = z.object({
  status: z.enum(['pending', 'resolved', 'dismissed']).default('pending'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export interface ReviewItemView {
  id: string;
  type: 'category' | 'mapping' | 'duplicate';
  status: 'pending' | 'resolved' | 'dismissed';
  reason: string;
  confidence: number | null;
  candidates: { value: string; probability: number }[];
  createdAt: string;
  transaction: Pick<
    TransactionView,
    'id' | 'date' | 'description' | 'amountMinor' | 'category' | 'categorySource'
  > | null;
}
