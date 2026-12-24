/**
 * PRIV-2 (DECISIONS.md A26): merchant keys and the Jev audit log must not
 * re-expose what description masking hides.
 */
import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';

import { Transaction } from '../../src/models/Transaction.js';
import {
  isSendableMerchantKey,
  loadCategorizeContext,
} from '../../src/services/categorizeContext.js';
import { ownMerchantKey } from '../../src/services/ingest/merchantKey.js';
import { summariseAnswers } from '../../src/services/jev/telemetry.js';
import { useTestDb } from '../helpers/db.js';

useTestDb();

const P2P = 'UPI-ASHA KUMAR-asha.kumar@okhdfc-REF';
const SHOP = 'POS CORNER STORE BANGALORE';

describe('merchant keys offered to D3', () => {
  it('keeps keys the masked description reproduces and drops ones it hides', () => {
    expect(isSendableMerchantKey(ownMerchantKey(SHOP), SHOP)).toBe(true);
    expect(ownMerchantKey(P2P)).toContain('kumar');
    expect(isSendableMerchantKey(ownMerchantKey(P2P), P2P)).toBe(false);
  });

  it('never puts a key derived from masked text into the context', async () => {
    const userId = new Types.ObjectId();
    const batchId = new Types.ObjectId();
    await Transaction.insertMany(
      [P2P, SHOP].map((description, i) => ({
        userId,
        batchId,
        date: new Date(Date.UTC(2026, 11, i + 1)),
        description,
        merchantKey: ownMerchantKey(description),
        amountMinor: -10000,
        kind: 'expense',
        categorySource: 'import',
        dedupeHash: `h${i}`,
      })),
    );

    const context = await loadCategorizeContext(userId, false);
    expect(context.existingMerchantKeys).toEqual([ownMerchantKey(SHOP)]);
    expect(JSON.stringify(context.existingMerchantKeys)).not.toMatch(/kumar|asha/);
  });
});

describe('Jev audit log', () => {
  it('keeps answer types and confidences, never the chosen values', () => {
    const summary = summariseAnswers({
      merchant_0: {
        type: 'choice',
        choice: 'asha-kumar',
        confidence: 0.92,
        probabilities: { 'asha-kumar': 0.92, new: 0.08 },
      },
      kind_0: { type: 'noul', noul: 0.7 },
      category_0: { type: 'refusal' },
    });
    expect(summary).toEqual({
      merchant_0: { type: 'choice', confidence: 0.92 },
      kind_0: { type: 'noul' },
      category_0: { type: 'refusal' },
    });
    expect(JSON.stringify(summary)).not.toContain('asha');
  });
});
