/**
 * Privacy regression (§12, always blocking): intercepts every outgoing Jev
 * request and asserts only allow-listed fields leave the server — descriptions,
 * derived labels and column headers; never amounts, balances, emails or ids.
 *
 * Phase A scaffold: it drives the decision layer directly with representative
 * D2–D4 states. Phase B extends it to run the real upload pipeline over the
 * sample corpus and assert the same invariants on every captured request.
 */
import { describe, expect, it } from 'vitest';

import {
  categoryQuestion,
  kindQuestion,
  merchantQuestion,
} from '../../src/services/jev/questions.js';
import {
  ALLOWED_STATE_KEYS,
  findPrivacyViolations,
  PrivacyViolationError,
} from '../../src/services/jev/privacy.js';
import type { JevState } from '../../src/services/jev/types.js';
import { buildLayer, type CapturedRequest } from '../helpers/jev.js';

const FORBIDDEN_KEY = /amount|balance|email|user|note|name|phone|batch|transaction|^_?id$/i;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

/** The invariants every captured outbound request must satisfy. */
function assertRequestIsPrivate(req: CapturedRequest) {
  expect(Object.keys(req.body).sort()).toEqual(['model', 'questions', 'state']);
  expect(req.headers).not.toHaveProperty('cookie');

  const walk = (value: unknown, path: string): void => {
    if (typeof value === 'number') throw new Error(`number sent at ${path}`);
    if (typeof value === 'string' && EMAIL.test(value)) throw new Error(`email sent at ${path}`);
    if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`));
    else if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value)) {
        if (FORBIDDEN_KEY.test(k)) throw new Error(`forbidden key ${path}.${k}`);
        walk(v, `${path}.${k}`);
      }
    }
  };
  walk(req.body.state, 'state');
}

const rowState: JevState = {
  description: 'UPI/412345678901/COFFEE HOUSE BLR/Paid via app',
  kindLabel: 'likely expense',
  merchantKey: 'coffee-house',
  existingMerchantKeys: ['coffee-house', 'metro-card'],
  hasDebitCreditColumns: true,
  examples: [{ description: 'POS COFFEE HOUSE KORAMANGALA', category: 'Food & Dining' }],
};

describe('outbound Jev payloads (decision 14)', () => {
  it('send only model, state and questions, with an allow-listed state', async () => {
    const { layer, transport } = buildLayer();
    await layer.decide({
      source: 'job',
      state: rowState,
      questions: {
        category: categoryQuestion({
          'Food & Dining': 'Restaurants, cafes, delivery',
          Other: 'None fits',
        }),
        merchant: merchantQuestion(['coffee-house', 'metro-card']),
        kind: kindQuestion(),
      },
    });

    expect(transport.requests).toHaveLength(1);
    for (const req of transport.requests) assertRequestIsPrivate(req);
  });

  it.each<[string, JevState]>([
    ['a numeric amount', { description: 'x', amountMinor: -49_900 } as unknown as JevState],
    ['an amount-shaped string', { description: '1,250.00' }],
    ['a rupee amount string', { description: '₹ 12,000' }],
    ['an email address', { description: 'paid to asha@example.com' }],
    ['a user id key', { description: 'x', userId: '65f0c0ffee' } as unknown as JevState],
    ['a balance key', { description: 'x', balance: '1000' } as unknown as JevState],
    ['a nested amount', { examples: [{ description: 'x', amount: '10' }] } as unknown as JevState],
  ])('block %s before anything is sent', async (_label, state) => {
    const { layer, transport } = buildLayer();
    await expect(
      layer.decide({ source: 'job', state, questions: { kind: kindQuestion() } }),
    ).rejects.toBeInstanceOf(PrivacyViolationError);
    expect(transport.requests).toHaveLength(0);
  });

  it('keep the allow-list free of identity and money keys', () => {
    for (const key of ALLOWED_STATE_KEYS) expect(key).not.toMatch(FORBIDDEN_KEY);
  });

  it('let ordinary descriptions with reference numbers through', () => {
    expect(findPrivacyViolations(rowState)).toEqual([]);
    expect(findPrivacyViolations({ description: 'NEFT-HDFC0001234-SALARY OCT' })).toEqual([]);
  });
});
