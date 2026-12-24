import type { ErrorEnvelope } from '@kavo/shared';
import { type Options, rateLimit, type Store } from 'express-rate-limit';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;

function rejected(message: string): ErrorEnvelope {
  return { error: { code: 'RATE_LIMITED', message } };
}

/**
 * Builds the store for one limiter, keyed by a prefix unique to that limiter.
 * Omitted: express-rate-limit's in-memory store (single instance). With
 * `SHARED_STATE=mongo` every instance shares one count (SEC-3, A29).
 */
export type StoreFactory = (prefix: string) => Store;

function limiter(
  name: string,
  limit: number,
  windowMs: number,
  storeFor: StoreFactory | undefined,
  extra: Partial<Options> = {},
  message?: string,
) {
  const options: Partial<Options> = {
    ...(storeFor ? { store: storeFor(name) } : {}),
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
 * uploads 10/hour/user. In-memory by default; a shared MongoDB store when
 * several instances run (SEC-3, `SHARED_STATE`).
 */
export const RATE_LIMITS = {
  globalPerMinute: 300,
  loginPerMinute: 10,
  uploadsPerHour: 10,
  /** Reset emails per IP per 15 minutes, so the form can't be used to flood an inbox. */
  forgotPasswordPer15Min: 5,
  /**
   * SEC-2: sign-ups per IP per minute. Each one costs a bcrypt hash (cost 12) on
   * the single event-loop thread, so the global 300/min would let one client
   * saturate the API.
   */
  registerPerMinute: 10,
  /** SEC-2: reset-password, change-password and account deletion per IP per minute (bcrypt each). */
  credentialPerMinute: 10,
} as const;

export type RateLimits = {
  globalPerMinute: number;
  loginPerMinute: number;
  uploadsPerHour: number;
  forgotPasswordPer15Min?: number;
  registerPerMinute?: number;
  credentialPerMinute?: number;
};

export const createGlobalLimiter = (
  perMinute: number = RATE_LIMITS.globalPerMinute,
  storeFor?: StoreFactory,
) => limiter('global', perMinute, MINUTE_MS, storeFor);
export const createLoginLimiter = (
  perMinute: number = RATE_LIMITS.loginPerMinute,
  storeFor?: StoreFactory,
) => limiter('login', perMinute, MINUTE_MS, storeFor);

/** Keyed by the authenticated user, so it must run after `requireAuth`. */
export const createUploadLimiter = (
  perHour: number = RATE_LIMITS.uploadsPerHour,
  storeFor?: StoreFactory,
) =>
  limiter(
    'uploads',
    perHour,
    HOUR_MS,
    storeFor,
    { keyGenerator: (req) => `user:${req.auth?.userId ?? 'anonymous'}` },
    'Upload limit reached — try again in an hour',
  );

export const createForgotPasswordLimiter = (
  per15Min: number = RATE_LIMITS.forgotPasswordPer15Min,
  storeFor?: StoreFactory,
) =>
  limiter(
    'forgot',
    per15Min,
    15 * MINUTE_MS,
    storeFor,
    {},
    'Too many reset requests — wait a few minutes and try again',
  );

export const createRegisterLimiter = (
  perMinute: number = RATE_LIMITS.registerPerMinute,
  storeFor?: StoreFactory,
) =>
  limiter(
    'register',
    perMinute,
    MINUTE_MS,
    storeFor,
    {},
    'Too many sign-ups from this network — wait a minute',
  );

/**
 * One shared budget per IP for every route that verifies or sets a password
 * outside sign-in (reset, change, account deletion): each costs a bcrypt hash.
 */
export const createCredentialLimiter = (
  perMinute: number = RATE_LIMITS.credentialPerMinute,
  storeFor?: StoreFactory,
) =>
  limiter(
    'credential',
    perMinute,
    MINUTE_MS,
    storeFor,
    {},
    'Too many attempts — wait a minute and try again',
  );
