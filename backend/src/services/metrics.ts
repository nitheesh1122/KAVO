import { Transaction } from '../models/Transaction.js';

/**
 * Correction rate — the north-star quality KPI (§10.3, plan §9): of the rows
 * Jev categorised recently, how many did the user change to another category?
 * Counts only; no descriptions, amounts or ids are ever reported.
 */
export async function correctionRate(windowDays = 30, now = new Date()) {
  const since = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);
  // `$type: 'string'` (equivalent to non-null here) lets the partial index serve it.
  const decidedFilter = { jevCategory: { $type: 'string' as const }, createdAt: { $gte: since } };
  const [decided, corrected] = await Promise.all([
    Transaction.countDocuments(decidedFilter),
    Transaction.countDocuments({
      ...decidedFilter,
      categorySource: 'user',
      $expr: { $ne: ['$category', '$jevCategory'] },
    }),
  ]);
  return {
    windowDays,
    decided,
    corrected,
    /** Null until there is something to measure. */
    rate: decided === 0 ? null : Math.round((corrected / decided) * 10_000) / 10_000,
  };
}
