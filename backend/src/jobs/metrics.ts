import { type Logger, safeError } from '../config/logger.js';
import { correctionRate } from '../services/metrics.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Emits the correction-rate KPI once a day (and a minute after boot) as a
 * structured log line — counts only (§10.3). A high rate is a signal to improve
 * the D2 question wording, never to add rules (plan §9).
 */
export function scheduleMetricsJob(
  logger: Logger,
  {
    intervalMs = DAY_MS,
    firstRunMs = 60_000,
    shouldRun = () => Promise.resolve(true),
  }: {
    intervalMs?: number;
    firstRunMs?: number;
    /** SCAL-1: a lease check, so the daily KPI is logged once, not once per instance. */
    shouldRun?: () => Promise<boolean>;
  } = {},
) {
  const tick = async () => {
    try {
      if (!(await shouldRun())) return;
      logger.info({ kpi: 'jev_correction_rate', ...(await correctionRate()) }, 'correction rate');
    } catch (err) {
      logger.error({ err: safeError(err) }, 'metrics job failed');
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
