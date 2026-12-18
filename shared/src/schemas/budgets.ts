import { z } from 'zod';

import { CATEGORIES } from '../constants/categories.js';

/** Spending categories a budget can cover: everything except money received. */
export const BUDGET_CATEGORIES = CATEGORIES.filter((c) => c !== 'Income');

const limitMinorSchema = z
  .int('Enter a whole number of paise')
  .refine((n) => n > 0 && Number.isSafeInteger(n), 'Enter a limit above zero');

/** `POST /budgets` — a standing monthly limit for one category (decision 17). */
export const createBudgetRequestSchema = z.strictObject({
  category: z.enum(BUDGET_CATEGORIES, { error: 'Choose a spending category' }),
  limitMinor: limitMinorSchema,
});
export type CreateBudgetRequest = z.infer<typeof createBudgetRequestSchema>;

/** `PATCH /budgets/:id`. */
export const updateBudgetRequestSchema = z
  .strictObject({ limitMinor: limitMinorSchema.optional(), isActive: z.boolean().optional() })
  .refine((b) => Object.keys(b).length > 0, { message: 'Nothing to update' });
export type UpdateBudgetRequest = z.infer<typeof updateBudgetRequestSchema>;

/** `GET /budgets/status?month&year`; both default to the month of the latest transaction. */
export const budgetStatusQuerySchema = z
  .object({
    month: z.coerce.number().int().min(1).max(12).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
  })
  .refine((q) => (q.month === undefined) === (q.year === undefined), {
    message: 'Give both month and year, or neither',
  });

/** D5 severity labels, mildest first. Colours are mapped from these in the UI. */
export const SEVERITY_LABELS = ['on_track', 'watch', 'close', 'over'] as const;
export type SeverityLabel = (typeof SEVERITY_LABELS)[number];

export interface BudgetView {
  id: string;
  category: string;
  limitMinor: number;
  isActive: boolean;
}

export interface BudgetSeverity {
  label: SeverityLabel;
  willExceed: boolean;
  confidence: number;
}

export interface BudgetStatus extends BudgetView {
  /** Spending in the month, as a positive number of paise. */
  spentMinor: number;
  /** Limit minus spending; negative when over. */
  remainingMinor: number;
  /** Whole percent of the limit used (can exceed one hundred). */
  pct: number;
  /** Null when no rating has ever been made (for example Jev unavailable). */
  severity: BudgetSeverity | null;
  /** True when the label shown is an earlier rating, not a fresh one. */
  stale: boolean;
}

export interface BudgetStatusResponse {
  year: number;
  month: number;
  /** Days of the month that have passed (the whole month for a past month). */
  daysElapsed: number;
  daysInMonth: number;
  budgets: BudgetStatus[];
  /** True when Jev could not rate the budgets this time. */
  degraded: boolean;
}
