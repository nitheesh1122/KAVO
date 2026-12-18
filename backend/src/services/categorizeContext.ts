import type { Types } from 'mongoose';

import { Transaction } from '../models/Transaction.js';
import type { CategorizeContext } from './jev/decisionLayer.js';

/**
 * What D2/D3 see besides the rows themselves: up to 20 of the user's merchant
 * keys and their 3 most recent corrections as examples (§7, P6). Shared by the
 * upload job and the retry job so both ask the same questions.
 */
export async function loadCategorizeContext(
  userId: Types.ObjectId,
  hasDebitCreditColumns: boolean,
): Promise<CategorizeContext> {
  const [merchantKeys, corrections] = await Promise.all([
    Transaction.distinct('merchantKey', { userId }),
    Transaction.find({ userId, categorySource: 'user' })
      .sort({ updatedAt: -1 })
      .limit(3)
      .select({ description: 1, category: 1 })
      .lean(),
  ]);
  return {
    existingMerchantKeys: merchantKeys.slice(0, 20),
    examples: corrections.map((c) => ({ description: c.description, category: c.category })),
    hasDebitCreditColumns,
  };
}
