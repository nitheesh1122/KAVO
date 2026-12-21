import { describe, expect, it } from 'vitest';

import { BACKOFF, createLoginBackoff } from '../../src/services/loginBackoff.js';

describe('login backoff', () => {
  it('allows the free attempts, then doubles the lock up to the cap', () => {
    let now = 0;
    const backoff = createLoginBackoff(() => now);
    for (let i = 0; i < BACKOFF.freeAttempts; i++) backoff.recordFailure('a@x.com');
    expect(backoff.waitMs('a@x.com')).toBe(0);

    backoff.recordFailure('a@x.com');
    expect(backoff.waitMs('a@x.com')).toBe(BACKOFF.firstLockMs);
    backoff.recordFailure('a@x.com');
    expect(backoff.waitMs('a@x.com')).toBe(BACKOFF.firstLockMs * 2);
    for (let i = 0; i < 30; i++) backoff.recordFailure('a@x.com');
    expect(backoff.waitMs('a@x.com')).toBe(BACKOFF.maxLockMs);

    now += BACKOFF.maxLockMs;
    expect(backoff.waitMs('a@x.com')).toBe(0);
    expect(backoff.waitMs('b@x.com')).toBe(0);
  });

  it('forgets an email after a quiet hour and on success', () => {
    let now = 0;
    const backoff = createLoginBackoff(() => now);
    for (let i = 0; i < BACKOFF.freeAttempts + 1; i++) backoff.recordFailure('a@x.com');
    now += BACKOFF.forgetAfterMs + 1;
    backoff.recordFailure('a@x.com');
    expect(backoff.waitMs('a@x.com')).toBe(0); // counting restarted

    for (let i = 0; i < BACKOFF.freeAttempts + 1; i++) backoff.recordFailure('b@x.com');
    backoff.recordSuccess('b@x.com');
    expect(backoff.waitMs('b@x.com')).toBe(0);
  });
});
