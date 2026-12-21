/**
 * Progressive login backoff per account (§9.2 "login 10/min/IP + progressive
 * backoff", Tier A). After a few wrong passwords in a row, each further failure
 * locks that email for twice as long, up to a cap. Known and unknown emails are
 * treated alike, so the lock never reveals whether an account exists. A
 * successful sign-in clears it. In-memory: correct for single-instance v1.
 */
export const BACKOFF = {
  /** Wrong passwords allowed before any lock. */
  freeAttempts: 5,
  firstLockMs: 2_000,
  maxLockMs: 15 * 60_000,
  /** Forget an email this long after its last failure. */
  forgetAfterMs: 60 * 60_000,
  maxTracked: 10_000,
} as const;

interface Entry {
  failures: number;
  lockedUntil: number;
  lastFailure: number;
}

export function createLoginBackoff(now: () => number = Date.now) {
  const entries = new Map<string, Entry>();

  const current = (email: string): Entry | undefined => {
    const entry = entries.get(email);
    if (entry && now() - entry.lastFailure > BACKOFF.forgetAfterMs) {
      entries.delete(email);
      return undefined;
    }
    return entry;
  };

  return {
    /** Milliseconds until this email may try again (0 = allowed now). */
    waitMs(email: string): number {
      const entry = current(email);
      return entry ? Math.max(0, entry.lockedUntil - now()) : 0;
    },

    recordFailure(email: string): void {
      const entry = current(email) ?? { failures: 0, lockedUntil: 0, lastFailure: 0 };
      entry.failures += 1;
      entry.lastFailure = now();
      const over = entry.failures - BACKOFF.freeAttempts;
      if (over > 0) {
        entry.lockedUntil =
          now() + Math.min(BACKOFF.firstLockMs * 2 ** (over - 1), BACKOFF.maxLockMs);
      }
      if (!entries.has(email) && entries.size >= BACKOFF.maxTracked) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(email, entry);
    },

    recordSuccess(email: string): void {
      entries.delete(email);
    },
  };
}

export type LoginBackoff = ReturnType<typeof createLoginBackoff>;
