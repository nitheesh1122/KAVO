import { z } from 'zod';

import { isoDaySchema } from './transactions.js';

/** `?from&to` for summary and by-category; both optional (absent = all time). */
export const dashboardRangeQuerySchema = z
  .object({ from: isoDaySchema.optional(), to: isoDaySchema.optional() })
  .refine((r) => !r.from || !r.to || r.from <= r.to, {
    path: ['to'],
    message: 'The end date must be on or after the start date',
  });
export type DashboardRange = z.infer<typeof dashboardRangeQuerySchema>;

/** `?months=6&to=` — months ending with the month of `to`, else the latest transaction. */
export const trendQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(12).default(6),
  to: isoDaySchema.optional(),
});

/** `?month=YYYY-MM` — compared with the month before; defaults to the latest month with data. */
export const insightsQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a YYYY-MM month')
    .optional(),
});

/** Income and expense exclude transfers, which are reported separately (A20). */
export interface DashboardSummary {
  totalIncomeMinor: number;
  totalExpenseMinor: number;
  netMinor: number;
  transferNetMinor: number;
  count: number;
}

export interface CategoryTotal {
  category: string;
  /** Signed paise (spending is negative). */
  totalMinor: number;
  /** Share of all spending in the range, in basis points (0–10000). */
  shareBp: number;
}

export interface TrendPoint {
  year: number;
  /** 1–12. */
  month: number;
  incomeMinor: number;
  expenseMinor: number;
}

export interface Insight {
  kind: 'spending_change' | 'income_change' | 'category_change' | 'category_new';
  text: string;
  /** Whole-percent change against the previous month; null for something new. */
  deltaPct: number | null;
  category?: string;
}

/** Dates of the user's earliest and latest transactions, for the range control. */
export interface DashboardBounds {
  earliest: string | null;
  latest: string | null;
}
