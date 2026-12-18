import type { Logger } from '../config/logger.js';
import type { RetryService } from '../services/retryPending.js';

export const RETRY_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Runs the retry job every 15 minutes (§10.1) and once shortly after boot, so a
 * key added or an outage ended is picked up without waiting. Runs never
 * overlap; a failed run is logged and the next one tries again.
 */
export function scheduleRetryJob(
  retry: RetryService,
  logger: Logger,
  { intervalMs = RETRY_INTERVAL_MS, firstRunMs = 30_000 } = {},
) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await retry.runOnce();
    } catch (err) {
      logger.error(
        { err: err instanceof Error ? { name: err.name, message: err.message } : 'unknown' },
        'retry job failed',
      );
    } finally {
      running = false;
    }
  };
  const first = setTimeout(() => void tick(), firstRunMs);
  const timer = setInterval(() => void tick(), intervalMs);
  first.unref();
  timer.unref();
  return {
    tick,
    stop() {
      clearTimeout(first);
      clearInterval(timer);
    },
  };
}
