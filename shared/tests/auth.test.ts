import { describe, expect, it } from 'vitest';

import {
  emailSchema,
  loginRequestSchema,
  passwordSchema,
  PRIVACY_NOTICE,
  registerRequestSchema,
} from '../src/index.js';

const messages = (value: unknown) => {
  const result = passwordSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe('emailSchema', () => {
  it('trims and lower-cases', () => {
    expect(emailSchema.parse('  Asha@Example.COM ')).toBe('asha@example.com');
  });

  it('rejects non-emails', () => {
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(emailSchema.safeParse('').success).toBe(false);
  });
});

describe('passwordSchema (§9.3 policy)', () => {
  it('accepts a password meeting every rule', () => {
    expect(messages('blue-river-42')).toEqual([]);
  });

  it('gives a specific message for each failed rule', () => {
    expect(messages('ab1')).toContain('Use at least 8 characters');
    expect(messages('abcdefghij')).toContain('Include at least one digit');
    expect(messages('1234567890')).toContain('Include at least one letter');
    expect(messages('Password123')).toContain('This password is too common — choose another');
  });

  it('enforces the 72-byte bcrypt limit in bytes, not characters', () => {
    expect(messages('a1' + 'x'.repeat(70))).toEqual([]);
    expect(messages('a1' + 'x'.repeat(71))).toContain('Password is too long');
    // 25 three-byte characters = 75 bytes but only 25 characters.
    expect(messages('a1' + '₹'.repeat(25))).toContain('Password is too long');
  });

  it('accepts non-ASCII letters and digits', () => {
    expect(messages('नमस्ते-दुनिया7')).toEqual([]);
  });
});

describe('request schemas', () => {
  it('register applies the password policy; login does not', () => {
    expect(registerRequestSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(
      false,
    );
    expect(loginRequestSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(true);
  });

  it('strips unknown keys', () => {
    const parsed = loginRequestSchema.parse({ email: 'a@b.co', password: 'x', $where: '1' });
    expect(parsed).toEqual({ email: 'a@b.co', password: 'x' });
  });
});

describe('PRIVACY_NOTICE (decision 14)', () => {
  it('never promises to send amounts or identity', () => {
    const sent = PRIVACY_NOTICE.sent.join(' ').toLowerCase();
    for (const word of ['amount', 'balance', 'email', 'note', 'identif']) {
      expect(sent).not.toContain(word);
    }
  });
});
