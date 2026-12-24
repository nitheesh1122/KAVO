import type { Types } from 'mongoose';

import { Transaction } from '../models/Transaction.js';
import { ownMerchantKey } from './ingest/merchantKey.js';
import type { CategorizeContext } from './jev/decisionLayer.js';
import { maskDescription } from './jev/privacy.js';

/** The most merchant keys D3 is offered (§7). */
const MAX_KEYS = 20;

/**
 * PRIV-2: a merchant key is built from the raw description, so it can carry
 * words that masking hides from Jev (a UPI handle holding a person's name). A
 * key is offered to D3 only when the *masked* description yields the same key,
 * so it reveals nothing the masked description doesn't already show.
 */
export function isSendableMerchantKey(key: string, description: string): boolean {
  return ownMerchantKey(maskDescription(description)) === key;
}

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
    Transaction.aggregate<{ _id: string; description: string }>([
      { $match: { userId } },
      { $group: { _id: '$merchantKey', description: { $first: '$description' } } },
      { $sort: { _id: 1 } },
    ]),
    Transaction.find({ userId, categorySource: 'user' })
      .sort({ updatedAt: -1 })
      .limit(3)
      .select({ description: 1, category: 1 })
      .lean(),
  ]);
  return {
    existingMerchantKeys: merchantKeys
      .filter((k) => isSendableMerchantKey(k._id, k.description))
      .slice(0, MAX_KEYS)
      .map((k) => k._id),
    examples: corrections.map((c) => ({ description: c.description, category: c.category })),
    hasDebitCreditColumns,
  };
}
