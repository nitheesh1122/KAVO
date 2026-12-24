import { LoginAttempt } from '../models/SharedCounter.js';
import { keyDigest, upsertOnce } from './sharedState/digest.js';

/**
 * Progressive login backoff (§9.2 "login 10/min/IP + progressive backoff",
 * Tier A; DECISIONS.md A23, revised in A26 for SEC-4).
 *
 * Two independent counters, both progressive (each failure past the free ones
 * locks for twice as long, up to a cap):
 *
 * - **per email and source IP**: the lock that a guessing client hits first. A
 *   stranger hammering someone's email from their own network locks only
 *   themselves out, never the owner signing in from elsewhere.
 * - **per email from every IP**: a much higher ceiling, so guessing spread over
 *   many addresses is still slowed down.
 *
 * Known and unknown emails are treated alike, so a lock never reveals whether an
 * account exists. A successful sign-in clears both counters for that email.
 * Two stores with the same rules: in-memory for a single instance, and MongoDB
 * (`createMongoLoginBackoff`) so every instance shares the counts (SEC-3, A29).
 */
export const BACKOFF = {
  /** Wrong passwords allowed from one IP for one email before any lock. */
  freeAttempts: 5,
  /** Wrong passwords allowed for one email across all IPs before a lock everywhere. */
  freeAttemptsAllSources: 50,
  firstLockMs: 2_000,
  maxLockMs: 15 * 60_000,
  /** Forget a counter this long after its last failure. */
  forgetAfterMs: 60 * 60_000,
  maxTracked: 10_000,
} as const;

interface Entry {
  failures: number;
  lockedUntil: number;
  lastFailure: number;
}

function createCounter(freeAttempts: number, now: () => number) {
  const entries = new Map<string, Entry>();

  const current = (key: string): Entry | undefined => {
    const entry = entries.get(key);
    if (entry && now() - entry.lastFailure > BACKOFF.forgetAfterMs) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  };

  return {
    waitMs(key: string): number {
      const entry = current(key);
      return entry ? Math.max(0, entry.lockedUntil - now()) : 0;
    },
    recordFailure(key: string): void {
      const entry = current(key) ?? { failures: 0, lockedUntil: 0, lastFailure: 0 };
      entry.failures += 1;
      entry.lastFailure = now();
      const lock = lockMsFor(entry.failures, freeAttempts);
      if (lock > 0) entry.lockedUntil = now() + lock;
      if (!entries.has(key) && entries.size >= BACKOFF.maxTracked) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(key, entry);
    },
    clear(predicate: (key: string) => boolean): void {
      for (const key of entries.keys()) if (predicate(key)) entries.delete(key);
    },
    delete(key: string): void {
      entries.delete(key);
    },
  };
}

/** Separator that cannot occur in a normalised email address. */
const SEP = '\u001f';

/** The async contract both stores meet, so callers never care which one runs. */
export interface LoginBackoff {
  /** Milliseconds until this email may try again from this IP (0 = allowed now). */
  waitMs(email: string, ip?: string): Promise<number>;
  recordFailure(email: string, ip?: string): Promise<void>;
  recordSuccess(email: string): Promise<void>;
}

/** Lock length after `failures` wrong passwords with `free` allowed (0 = no lock). */
export function lockMsFor(failures: number, free: number): number {
  const over = failures - free;
  return over > 0 ? Math.min(BACKOFF.firstLockMs * 2 ** (over - 1), BACKOFF.maxLockMs) : 0;
}

export function createLoginBackoff(now: () => number = Date.now): LoginBackoff {
  const perSource = createCounter(BACKOFF.freeAttempts, now);
  const perEmail = createCounter(BACKOFF.freeAttemptsAllSources, now);
  const sourceKey = (email: string, ip: string) => `${email}${SEP}${ip}`;

  return {
    waitMs(email, ip = '') {
      return Promise.resolve(
        Math.max(perSource.waitMs(sourceKey(email, ip)), perEmail.waitMs(email)),
      );
    },

    recordFailure(email, ip = '') {
      perSource.recordFailure(sourceKey(email, ip));
      perEmail.recordFailure(email);
      return Promise.resolve();
    },

    recordSuccess(email) {
      perEmail.delete(email);
      perSource.clear((key) => key.startsWith(`${email}${SEP}`));
      return Promise.resolve();
    },
  };
}

/**
 * MongoDB-backed backoff (SEC-3): the same two counters and lock rules, shared
 * by every instance. Each failure is one atomic update; keys and the email are
 * stored only as SHA-256 digests, and a TTL removes a counter an hour after
 * its last failure.
 */
export function createMongoLoginBackoff(now: () => number = Date.now): LoginBackoff {
  const sourceId = (email: string, ip: string) => keyDigest(`source${SEP}${email}${SEP}${ip}`);
  const emailId = (email: string) => keyDigest(`email${SEP}${email}`);

  const wait = async (id: string): Promise<number> => {
    const t = now();
    const doc = await LoginAttempt.findById(id, { lockedUntil: 1, lastFailure: 1 }).lean();
    if (!doc || t - doc.lastFailure.getTime() > BACKOFF.forgetAfterMs) return 0;
    return Math.max(0, doc.lockedUntil.getTime() - t);
  };

  const fail = async (id: string, email: string, free: number) => {
    const t = now();
    const recent = { $gt: ['$lastFailure', new Date(t - BACKOFF.forgetAfterMs)] };
    await upsertOnce(() =>
      LoginAttempt.collection.updateOne(
        { _id: id as never },
        [
          {
            $set: {
              emailHash: keyDigest(email),
              failures: { $cond: [recent, { $add: ['$failures', 1] }, 1] },
              lockedUntil: { $cond: [recent, '$lockedUntil', new Date(0)] },
              lastFailure: new Date(t),
              expiresAt: new Date(t + BACKOFF.forgetAfterMs),
            },
          },
          {
            $set: {
              lockedUntil: {
                $let: {
                  vars: { over: { $subtract: ['$failures', free] } },
                  in: {
                    $cond: [
                      { $gt: ['$$over', 0] },
                      {
                        $add: [
                          new Date(t),
                          {
                            $min: [
                              {
                                $multiply: [
                                  BACKOFF.firstLockMs,
                                  { $pow: [2, { $subtract: ['$$over', 1] }] },
                                ],
                              },
                              BACKOFF.maxLockMs,
                            ],
                          },
                        ],
                      },
                      '$lockedUntil',
                    ],
                  },
                },
              },
            },
          },
        ],
        { upsert: true },
      ),
    );
  };

  return {
    async waitMs(email, ip = '') {
      const [source, all] = await Promise.all([wait(sourceId(email, ip)), wait(emailId(email))]);
      return Math.max(source, all);
    },

    async recordFailure(email, ip = '') {
      await Promise.all([
        fail(sourceId(email, ip), email, BACKOFF.freeAttempts),
        fail(emailId(email), email, BACKOFF.freeAttemptsAllSources),
      ]);
    },

    async recordSuccess(email) {
      await LoginAttempt.deleteMany({ emailHash: keyDigest(email) });
    },
  };
}
