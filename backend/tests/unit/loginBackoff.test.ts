/**
 * Login backoff (A23, SEC-4 in A26). Every scenario runs against both stores:
 * in-memory and the shared MongoDB store (SEC-3, A29), which must behave alike.
 */
import { describe, expect, it } from 'vitest';

import { LoginAttempt } from '../../src/models/SharedCounter.js';
import {
  BACKOFF,
  createLoginBackoff,
  createMongoLoginBackoff,
  type LoginBackoff,
} from '../../src/services/loginBackoff.js';
import { useTestDb } from '../helpers/db.js';

useTestDb();

const STORES: [string, (now: () => number) => LoginBackoff][] = [
  ['memory', createLoginBackoff],
  ['mongo', createMongoLoginBackoff],
];

const fail = async (
  backoff: LoginBackoff,
  times: number,
  email: string,
  ip?: (i: number) => string,
) => {
  for (let i = 0; i < times; i++) await backoff.recordFailure(email, ip?.(i));
};

describe.each(STORES)('login backoff (%s store)', (_name, create) => {
  it('allows the free attempts, then doubles the lock up to the cap', async () => {
    let now = 1_000_000;
    const backoff = create(() => now);
    await fail(backoff, BACKOFF.freeAttempts, 'a@x.com');
    expect(await backoff.waitMs('a@x.com')).toBe(0);

    await backoff.recordFailure('a@x.com');
    expect(await backoff.waitMs('a@x.com')).toBe(BACKOFF.firstLockMs);
    await backoff.recordFailure('a@x.com');
    expect(await backoff.waitMs('a@x.com')).toBe(BACKOFF.firstLockMs * 2);
    await fail(backoff, 30, 'a@x.com');
    expect(await backoff.waitMs('a@x.com')).toBe(BACKOFF.maxLockMs);

    now += BACKOFF.maxLockMs;
    expect(await backoff.waitMs('a@x.com')).toBe(0);
    expect(await backoff.waitMs('b@x.com')).toBe(0);
  });

  it('forgets an email after a quiet hour and on success', async () => {
    let now = 1_000_000;
    const backoff = create(() => now);
    await fail(backoff, BACKOFF.freeAttempts + 1, 'a@x.com');
    now += BACKOFF.forgetAfterMs + 1;
    await backoff.recordFailure('a@x.com');
    expect(await backoff.waitMs('a@x.com')).toBe(0); // counting restarted

    await fail(backoff, BACKOFF.freeAttempts + 1, 'b@x.com');
    await backoff.recordSuccess('b@x.com');
    expect(await backoff.waitMs('b@x.com')).toBe(0);
  });

  it("a stranger's failures from one IP never lock the owner signing in from another (SEC-4)", async () => {
    const backoff = create(() => 1_000_000);
    await fail(backoff, 30, 'a@x.com', () => '203.0.113.9');
    expect(await backoff.waitMs('a@x.com', '203.0.113.9')).toBeGreaterThan(0);
    expect(await backoff.waitMs('a@x.com', '198.51.100.4')).toBe(0);
  });

  it('still slows guessing spread across many IPs, past a higher ceiling', async () => {
    const backoff = create(() => 1_000_000);
    await fail(backoff, BACKOFF.freeAttemptsAllSources, 'a@x.com', (i) => `10.0.0.${i}`);
    expect(await backoff.waitMs('a@x.com', '192.0.2.1')).toBe(0);
    await backoff.recordFailure('a@x.com', '10.0.1.1');
    expect(await backoff.waitMs('a@x.com', '192.0.2.1')).toBe(BACKOFF.firstLockMs);
  });

  it('success clears every counter for that email', async () => {
    const backoff = create(() => 1_000_000);
    await fail(backoff, 10, 'a@x.com', () => '203.0.113.9');
    await backoff.recordSuccess('a@x.com');
    expect(await backoff.waitMs('a@x.com', '203.0.113.9')).toBe(0);
  });
});

describe('shared backoff store (SEC-3)', () => {
  it('is shared between instances and stores no email or IP in clear', async () => {
    const instanceA = createMongoLoginBackoff(() => 1_000_000);
    const instanceB = createMongoLoginBackoff(() => 1_000_000);
    await fail(instanceA, BACKOFF.freeAttempts + 1, 'a@x.com', () => '203.0.113.9');
    expect(await instanceB.waitMs('a@x.com', '203.0.113.9')).toBe(BACKOFF.firstLockMs);

    const stored = JSON.stringify(await LoginAttempt.find().lean());
    expect(stored).not.toContain('a@x.com');
    expect(stored).not.toContain('203.0.113.9');
  });

  it('counts every failure when many arrive at once', async () => {
    const backoff = createMongoLoginBackoff(() => 1_000_000);
    await Promise.all(
      Array.from({ length: BACKOFF.freeAttempts + 3 }, () =>
        backoff.recordFailure('a@x.com', '203.0.113.9'),
      ),
    );
    expect(await backoff.waitMs('a@x.com', '203.0.113.9')).toBe(BACKOFF.firstLockMs * 4);
  });
});
