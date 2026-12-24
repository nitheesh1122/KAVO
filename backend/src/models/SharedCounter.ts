import { model, Schema } from 'mongoose';

/**
 * SEC-3 / SCAL-1 (DECISIONS.md A29): shared counters for rate limits and login
 * backoff, so every API instance sees the same counts. `_id` is a SHA-256
 * digest of the counter's key: no IP address or email is stored in clear.
 */
const rateLimitSchema = new Schema(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    resetAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false, collection: 'ratelimits' },
);

export const RateLimitCounter = model('RateLimitCounter', rateLimitSchema);

const loginAttemptSchema = new Schema(
  {
    _id: { type: String, required: true },
    /** Digest of the email alone, so a successful sign-in can clear every counter for it. */
    emailHash: { type: String, required: true, index: true },
    failures: { type: Number, required: true },
    lockedUntil: { type: Date, required: true },
    lastFailure: { type: Date, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { versionKey: false, collection: 'loginattempts' },
);

export const LoginAttempt = model('LoginAttempt', loginAttemptSchema);

/** One row per scheduled job: which instance holds it and until when (SCAL-1). */
const jobLockSchema = new Schema(
  {
    _id: { type: String, required: true },
    owner: { type: String, required: true },
    lockedUntil: { type: Date, required: true },
  },
  { versionKey: false, collection: 'joblocks' },
);

export const JobLock = model('JobLock', jobLockSchema);
