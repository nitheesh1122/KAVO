import { describe, expect, it } from 'vitest';

import {
  hmacToken,
  isValidCsrfToken,
  issueCsrfToken,
  randomToken,
  signAccessToken,
  verifyAccessToken,
} from '../../src/services/tokens.js';

const SECRET = 'unit-test-secret-0123456789abcdef012345';

describe('access tokens', () => {
  it('round-trips the user id', async () => {
    const token = await signAccessToken(SECRET, 'user-1', 60_000);
    expect(await verifyAccessToken(SECRET, token)).toBe('user-1');
  });

  it('returns null for a wrong secret, garbage or an alg=none token', async () => {
    const token = await signAccessToken(SECRET, 'user-1', 60_000);
    expect(await verifyAccessToken(`${SECRET}x`, token)).toBeNull();
    expect(await verifyAccessToken(SECRET, 'garbage')).toBeNull();

    const [, payload] = token.split('.');
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${payload}.`;
    expect(await verifyAccessToken(SECRET, none)).toBeNull();
  });
});

describe('CSRF tokens', () => {
  it('validates tokens it issued', () => {
    expect(isValidCsrfToken(SECRET, issueCsrfToken(SECRET))).toBe(true);
  });

  it('rejects tampered, foreign or malformed tokens', () => {
    const token = issueCsrfToken(SECRET);
    expect(isValidCsrfToken(SECRET, `${token}x`)).toBe(false);
    expect(isValidCsrfToken(`${SECRET}x`, token)).toBe(false);
    expect(isValidCsrfToken(SECRET, 'a.b.c')).toBe(false);
    expect(isValidCsrfToken(SECRET, '')).toBe(false);
  });
});

describe('random and hashed tokens', () => {
  it('produces 256-bit URL-safe tokens that do not repeat', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('hashes deterministically per secret', () => {
    expect(hmacToken(SECRET, 't')).toBe(hmacToken(SECRET, 't'));
    expect(hmacToken(SECRET, 't')).not.toBe(hmacToken(`${SECRET}x`, 't'));
  });
});
