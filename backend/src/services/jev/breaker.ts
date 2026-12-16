import { BREAKER } from './policy.js';

export type BreakerStatus = 'closed' | 'open' | 'unconfigured';
export type BreakerOpenReason = 'budget' | 'failures';

export class JevBreakerOpenError extends Error {
  constructor(readonly reason: BreakerOpenReason) {
    super(`Jev circuit breaker is open (${reason}); decision queued`);
    this.name = 'JevBreakerOpenError';
  }
}

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`;

/**
 * Cost cap + consecutive-failure circuit (§7, plan §5). When open, new
 * decisions are queued for review — never guessed. Resets on calendar-month
 * rollover or manually (runbook). In-process state, matching the single-instance
 * v1 (§10.1); `seedSpend` restores the month's spend from telemetry at boot.
 */
export function createBreaker(options: { monthlyBudgetUsd: number; now?: () => Date }) {
  const now = options.now ?? (() => new Date());
  let month = monthKey(now());
  let spentUsd = 0;
  let consecutiveFailures = 0;

  const rollover = () => {
    const current = monthKey(now());
    if (current !== month) {
      month = current;
      spentUsd = 0;
      consecutiveFailures = 0;
    }
  };

  const openReason = (): BreakerOpenReason | null => {
    rollover();
    if (spentUsd >= options.monthlyBudgetUsd) return 'budget';
    if (consecutiveFailures >= BREAKER.consecutiveFailureLimit) return 'failures';
    return null;
  };

  return {
    status(): BreakerStatus {
      return openReason() ? 'open' : 'closed';
    },
    /** Throws when open so callers take the queued/review path. */
    assertClosed(): void {
      const reason = openReason();
      if (reason) throw new JevBreakerOpenError(reason);
    },
    recordSuccess(costUsd: number): void {
      rollover();
      spentUsd += costUsd;
      consecutiveFailures = 0;
    },
    recordFailure(): void {
      rollover();
      consecutiveFailures += 1;
    },
    seedSpend(usd: number): void {
      rollover();
      spentUsd = usd;
    },
    /** Manual reset (runbook): clears the failure counter; the spend cap still applies. */
    reset(): void {
      consecutiveFailures = 0;
    },
    snapshot() {
      rollover();
      return { month, spentUsd, consecutiveFailures };
    },
  };
}

export type Breaker = ReturnType<typeof createBreaker>;
