import type { ErrorEnvelope } from '@kavo/shared';
import { rateLimit, type Options } from 'express-rate-limit';

const MINUTE_MS = 60_000;

const rejected: ErrorEnvelope = {
  error: { code: 'RATE_LIMITED', message: 'Too many requests — wait a minute and try again' },
};

function limiter(limit: number, windowMs: number) {
  const options: Partial<Options> = {
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json(rejected);
    },
  };
  return rateLimit(options);
}

/**
 * Deterministic rate limits (§9.2, Tier A): global 300/min/IP and login
 * 10/min/IP. In-memory store — correct for the single-instance v1 (§10.1).
 */
export const RATE_LIMITS = { globalPerMinute: 300, loginPerMinute: 10 } as const;

export type RateLimits = { globalPerMinute: number; loginPerMinute: number };

export const createGlobalLimiter = (perMinute: number = RATE_LIMITS.globalPerMinute) =>
  limiter(perMinute, MINUTE_MS);
export const createLoginLimiter = (perMinute: number = RATE_LIMITS.loginPerMinute) =>
  limiter(perMinute, MINUTE_MS);
