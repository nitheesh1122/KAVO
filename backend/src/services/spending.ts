import type { Types } from 'mongoose';

import { Transaction } from '../models/Transaction.js';
import { monthStart } from './calendar.js';

/**
 * Spending per category for one calendar month, as positive magnitudes in
 * integer paise (SMELL-2: the one read model shared by the dashboard insight
 * strip and budget status). Transfers and income are excluded.
 */
export async function monthlySpendByCategory(
  userId: Types.ObjectId,
  year: number,
  month: number,
): Promise<Map<string, number>> {
  const rows = await Transaction.aggregate<{ _id: string; total: number }>([
    {
      $match: {
        userId,
        kind: 'expense',
        date: { $gte: monthStart(year, month), $lt: monthStart(year, month + 1) },
      },
    },
    { $group: { _id: '$category', total: { $sum: '$amountMinor' } } },
  ]);
  return new Map(rows.map((r) => [r._id, -r.total]));
}
