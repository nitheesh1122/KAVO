import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { amountMinorSchema, errorEnvelopeSchema, successEnvelopeSchema } from '../src/index.js';

describe('amountMinorSchema', () => {
  it('accepts signed integer paise', () => {
    expect(amountMinorSchema.parse(125_050)).toBe(125_050);
    expect(amountMinorSchema.parse(-49_900)).toBe(-49_900);
    expect(amountMinorSchema.parse(0)).toBe(0);
  });

  it('rejects floating-point and non-numeric values', () => {
    expect(amountMinorSchema.safeParse(1250.5).success).toBe(false);
    expect(amountMinorSchema.safeParse('125050').success).toBe(false);
    expect(amountMinorSchema.safeParse(Number.NaN).success).toBe(false);
  });

  it('rejects integers beyond the safe range', () => {
    expect(amountMinorSchema.safeParse(Number.MAX_SAFE_INTEGER + 1).success).toBe(false);
  });
});

describe('errorEnvelopeSchema', () => {
  it('accepts a known error code', () => {
    const parsed = errorEnvelopeSchema.parse({ error: { code: 'NOT_FOUND', message: 'x' } });
    expect(parsed.error.code).toBe('NOT_FOUND');
  });

  it('rejects an unknown error code', () => {
    const result = errorEnvelopeSchema.safeParse({ error: { code: 'NOPE', message: 'x' } });
    expect(result.success).toBe(false);
  });
});

describe('successEnvelopeSchema', () => {
  it('wraps the given data schema', () => {
    const schema = successEnvelopeSchema(z.object({ id: z.string() }));
    expect(schema.safeParse({ data: { id: 'a' } }).success).toBe(true);
    expect(schema.safeParse({ data: { id: 1 } }).success).toBe(false);
  });
});
