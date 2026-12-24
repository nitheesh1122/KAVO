/**
 * SEC-1 / REL-1 (DECISIONS.md A26): every outbound description is masked, and a
 * row the guard would still refuse is withheld on its own instead of failing its
 * whole chunk.
 */
import { describe, expect, it } from 'vitest';

import { findPrivacyViolations, MASK, maskDescription } from '../../src/services/jev/privacy.js';
import { lowestConfidence } from '../../src/services/jev/decisionLayer.js';
import { buildLayer } from '../helpers/jev.js';

const context = { existingMerchantKeys: [], examples: [], hasDebitCreditColumns: false };

describe('maskDescription', () => {
  it.each([
    ['UPI/asha.k@okaxis/Paid', `UPI/${MASK.contact}/Paid`],
    // `-` can be part of a UPI handle, so a hyphen-joined token is masked whole
    // (privacy over categorisation accuracy).
    ['UPI-ZOMATO-zomato@hdfcbank-HDFC0000499', MASK.contact],
    ['UPI/ZOMATO/zomato@hdfcbank/Food', `UPI/ZOMATO/${MASK.contact}/Food`],
    ['IMPS 9876543210 rent', `IMPS ${MASK.contact} rent`],
    ['refund to asha@example.com', `refund to ${MASK.contact}`],
    ['a@/b.com', `${MASK.contact}`],
    ['000123456', MASK.number],
    ['1,250.00', MASK.number],
    ['NEFT-HDFC0001234-SALARY OCT', 'NEFT-HDFC0001234-SALARY OCT'],
    ['POS 4587XXXX1234 COFFEE HOUSE', 'POS 4587XXXX1234 COFFEE HOUSE'],
  ])('masks %j as %j', (input, expected) => {
    expect(maskDescription(input)).toBe(expected);
    expect(findPrivacyViolations({ description: maskDescription(input) })).toEqual([]);
  });
});

describe('outbound descriptions', () => {
  it('never sends a UPI handle, mobile number or email in D2 state', async () => {
    const { layer, transport } = buildLayer([]);
    await layer.categorizeRows(
      [
        { description: 'UPI/asha.k@okaxis/Paid', structuralKind: 'expense', ownMerchantKey: 'a' },
        { description: 'IMPS 9876543210 rent', structuralKind: 'expense', ownMerchantKey: 'b' },
      ],
      {
        ...context,
        examples: [{ description: 'paid to ravi@example.com', category: 'Shopping' }],
      },
    );
    const body = JSON.stringify(transport.requests.map((r) => r.body.state));
    expect(body).not.toMatch(/okaxis|asha|9876543210|ravi@example\.com/);
    for (const req of transport.requests) {
      expect(findPrivacyViolations(req.body.state)).toEqual([]);
    }
  });

  it('masks D6 and D7 descriptions too', async () => {
    const { layer, transport } = buildLayer([]);
    await layer.surfaceReminders([
      {
        description: 'UPI/landlord@okicici/RENT',
        category: 'Rent & Housing',
        daysUntilDue: 3,
        paidThisCycle: false,
        pastOffsets: [],
      },
    ]);
    await layer.checkDuplicates([
      {
        description: 'IMPS 9876543210',
        candidates: [{ description: 'UPI/x@oksbi', dayGap: 1 }],
      },
    ]);
    const body = JSON.stringify(transport.requests.map((r) => r.body.state));
    expect(body).not.toMatch(/landlord|9876543210|x@oksbi/);
  });

  it('leaves nothing for the guard to refuse once a description is masked', () => {
    const tricky = ['a@/b.com', 'x;y@z.co', '₹ 12,000', '9876543210', 'mail me: p.q@r.in/x'];
    for (const text of tricky) {
      expect(findPrivacyViolations({ description: maskDescription(text) })).toEqual([]);
    }
  });
});

describe('lowestConfidence (EDGE-1)', () => {
  it('is null for an empty answer set and the minimum otherwise', () => {
    expect(lowestConfidence({})).toBeNull();
    expect(lowestConfidence({ date: 0.9, amount: 0.7 })).toBe(0.7);
  });
});
