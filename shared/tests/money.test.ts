import { describe, expect, it } from 'vitest';

import {
  isoDaySchema,
  paiseToRupeesText,
  rupeesTextToPaise,
  transactionListQuerySchema,
  updateTransactionRequestSchema,
} from '../src/index.js';

describe('rupeesTextToPaise', () => {
  it.each([
    ['1', 100],
    ['1,250.5', 125050],
    ['1,24,500.50', 12450050],
    [' 0.01 ', 1],
    ['344.19', 34419],
    ['0.10', 10],
  ])('reads %s as %i paise', (text, paise) => {
    expect(rupeesTextToPaise(text)).toBe(paise);
  });

  it.each(['', 'abc', '-5', '0', '0.00', '1.234', '1e3', '12.', '.5', '99999999999999'])(
    'rejects %j',
    (text) => {
      expect(rupeesTextToPaise(text)).toBeNull();
    },
  );

  it('never goes through floating point (0.29 is 29 paise, not 28.999…)', () => {
    expect(rupeesTextToPaise('0.29')).toBe(29);
    expect(rupeesTextToPaise('1005.35')).toBe(100535);
  });
});

describe('paiseToRupeesText', () => {
  it.each([
    [34419, '344.19'],
    [-34419, '344.19'],
    [5, '0.05'],
    [100, '1.00'],
    [12450050, '124500.50'],
  ])('formats %i as %s', (paise, text) => {
    expect(paiseToRupeesText(paise)).toBe(text);
  });

  it('round-trips with the parser', () => {
    for (const paise of [1, 99, 100, 123456, 987654321]) {
      expect(rupeesTextToPaise(paiseToRupeesText(paise))).toBe(paise);
    }
  });
});

describe('isoDaySchema', () => {
  it('accepts real calendar days', () => {
    expect(isoDaySchema.parse('2026-12-31')).toBe('2026-12-31');
    expect(isoDaySchema.parse('2028-02-29')).toBe('2028-02-29');
  });

  it.each(['2026-02-30', '2026-13-01', '2027-02-29', '2026-1-1', '01/12/2026'])(
    'rejects %s',
    (day) => {
      expect(isoDaySchema.safeParse(day).success).toBe(false);
    },
  );
});

describe('transaction request schemas', () => {
  it('requires the range to run forwards', () => {
    expect(
      transactionListQuerySchema.safeParse({ from: '2026-12-10', to: '2026-12-01' }).success,
    ).toBe(false);
    expect(transactionListQuerySchema.parse({}).limit).toBe(50);
  });

  it('accepts only known fields with valid values on update', () => {
    expect(updateTransactionRequestSchema.safeParse({ category: 'Groceries' }).success).toBe(true);
    expect(updateTransactionRequestSchema.safeParse({ amountMinor: -500 }).success).toBe(true);
    for (const body of [
      {},
      { amountMinor: 0 },
      { amountMinor: 1.5 },
      { category: 'Snacks' },
      { kind: 'income' },
    ]) {
      expect(updateTransactionRequestSchema.safeParse(body).success).toBe(false);
    }
  });
});
