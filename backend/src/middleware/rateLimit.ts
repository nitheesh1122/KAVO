import type { ErrorEnvelope } from '@kavo/shared';
import { type Options, rateLimit } from 'express-rate-limit';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function rejected(message: string): ErrorEnvelope {
  return { error: { code: 'RATE_LIMITED', message } };
}

function limiter(limit: number, windowMs: number, extra: Partial<Options> = {}, message?: string) {
  const options: Partial<Options> = {
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json(rejected(message ?? 'Too many requests — wait a minute and try again'));
    },
    ...extra,
  };
  return rateLimit(options);
}

/**
 * Deterministic rate limits (§9.2, Tier A): global 300/min/IP, login 10/min/IP
 * (plus per-account backoff, see loginBackoff.ts), reset emails 5/15 min/IP and
 * uploads 10/hour/user. In-memory store — correct for the single-instance
 * v1 (§10.1).
 */
export const RATE_LIMITS = {
  globalPerMinute: 300,
  loginPerMinute: 10,
  uploadsPerHour: 10,
  /** Reset emails per IP per 15 minutes, so the form can't be used to flood an inbox. */
  forgotPasswordPer15Min: 5,
} as const;

export type RateLimits = {
  globalPerMinute: number;
  loginPerMinute: number;
  uploadsPerHour: number;
  forgotPasswordPer15Min?: number;
};

export const createGlobalLimiter = (perMinute: number = RATE_LIMITS.globalPerMinute) =>
  limiter(perMinute, MINUTE_MS);
export const createLoginLimiter = (perMinute: number = RATE_LIMITS.loginPerMinute) =>
  limiter(perMinute, MINUTE_MS);

/** Keyed by the authenticated user, so it must run after `requireAuth`. */
export const createUploadLimiter = (perHour: number = RATE_LIMITS.uploadsPerHour) =>
  limiter(
    perHour,
    HOUR_MS,
    { keyGenerator: (req) => `user:${req.auth?.userId ?? 'anonymous'}` },
    'Upload limit reached — try again in an hour',
  );

export const createForgotPasswordLimiter = (
  per15Min: number = RATE_LIMITS.forgotPasswordPer15Min,
) =>
  limiter(
    per15Min,
    15 * MINUTE_MS,
    {},
    'Too many reset requests — wait a few minutes and try again',
  );
