/**
 * REL-1 (DECISIONS.md A26): a row the privacy guard refuses is withheld on its
 * own; the rest of its chunk is still decided. Masking normally leaves nothing
 * for the guard to refuse, so it is switched off here to exercise the defence.
 */
import { describe, expect, it, vi } from 'vitest';

import type * as Privacy from '../../src/services/jev/privacy.js';

vi.mock('../../src/services/jev/privacy.js', async (importOriginal) => ({
  ...(await importOriginal<typeof Privacy>()),
  maskDescription: (value: string) => value,
}));

const { buildLayer } = await import('../helpers/jev.js');

describe('row-level isolation', () => {
  it('decides every other row of a chunk when one row is withheld', async () => {
    const { layer, transport } = buildLayer([]);
    const rows = Array.from({ length: 5 }, (_, i) => ({
      description: i === 2 ? 'refund to asha@example.com' : `COFFEE HOUSE ${i}`,
      structuralKind: 'expense' as const,
      ownMerchantKey: `k${i}`,
    }));
    const { decisions, stats } = await layer.categorizeRows(rows, {
      existingMerchantKeys: [],
      examples: [],
      hasDebitCreditColumns: false,
    });

    expect(decisions).toHaveLength(5);
    expect(transport.requests).toHaveLength(1);
    const sent = (transport.requests[0]?.body.state as { transactions: { description: string }[] })
      .transactions;
    expect(sent.map((t) => t.description)).toEqual([
      'COFFEE HOUSE 0',
      'COFFEE HOUSE 1',
      'COFFEE HOUSE 3',
      'COFFEE HOUSE 4',
    ]);
    expect(decisions[2]?.category.review).toBe('JEV_UNAVAILABLE');
    expect(stats.degraded).toBe(true);
  });

  it('makes no call at all when every row of a chunk is withheld', async () => {
    const { layer, transport } = buildLayer([]);
    const { decisions } = await layer.categorizeRows(
      [{ description: 'a@b.com', structuralKind: 'expense', ownMerchantKey: 'k' }],
      { existingMerchantKeys: [], examples: [], hasDebitCreditColumns: false },
    );
    expect(transport.requests).toHaveLength(0);
    expect(decisions[0]?.category.review).toBe('JEV_UNAVAILABLE');
  });
});
