import type { LoginResponse, MeResponse } from '@kavo/shared';
import bcrypt from 'bcryptjs';
import { isValidObjectId, mongo } from 'mongoose';

import type { Logger } from '../config/logger.js';
import { AppError } from '../errors.js';
import { EmailToken } from '../models/EmailToken.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { User } from '../models/User.js';
import { type BackgroundTasks, createBackgroundTasks } from './background.js';
import { type Mailer, sendSafely } from './email.js';
import { createLoginBackoff, type LoginBackoff } from './loginBackoff.js';
import type { SessionValidator } from './sessions.js';
import { hmacToken, newFamilyId, randomToken, sha256, signAccessToken } from './tokens.js';

const BCRYPT_COST = 12; // §9.3, decision 10
const RESET_TOKEN_TTL_MS = 30 * 60_000; // §5.3
/**
 * AUTH-1 (DECISIONS.md A26): a token rotated this recently and presented again is
 * a parallel refresh from another tab, not theft. It gets a plain 401 that leaves
 * the cookies alone (the browser already holds the successor) and the family
 * stays valid. Reuse after the window still revokes the whole family.
 */
export const REFRESH_REUSE_GRACE_MS = 15_000;

export interface AuthConfig {
  accessSecret: string;
  refreshSecret: string;
  accessTtlMs: number;
  refreshTtlMs: number;
  appUrl: string;
}

/** A freshly issued refresh token: the raw value goes into the cookie only. */
export interface IssuedRefresh {
  token: string;
  expiresAt: Date;
}

export interface Session {
  accessToken: string;
  refresh: IssuedRefresh;
}

const invalidCredentials = () =>
  new AppError('INVALID_CREDENTIALS', 401, 'Email or password is incorrect');
const invalidRefresh = () => new AppError('TOKEN_INVALID', 401, 'Session expired — sign in again');
/** A just-rotated token presented again inside the grace window (AUTH-1). */
export class RefreshSupersededError extends AppError {
  constructor() {
    super('TOKEN_INVALID', 401, 'Session expired — sign in again');
    this.name = 'RefreshSupersededError';
  }
}
const invalidReset = () =>
  new AppError('TOKEN_INVALID', 400, 'This reset link is invalid or has expired');

export function createAuthService(
  config: AuthConfig,
  mailer: Mailer,
  logger: Logger,
  options: {
    backoff?: LoginBackoff;
    sessions?: SessionValidator;
    background?: BackgroundTasks;
  } = {},
) {
  const backoff = options.backoff ?? createLoginBackoff();
  const background = options.background ?? createBackgroundTasks(logger);
  const forgetSessions = (userId: string) => options.sessions?.forget(userId);
  const hashRefresh = (token: string) => hmacToken(config.refreshSecret, token);

  // Compared against when the email is unknown so both paths cost one bcrypt verify.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = () => (dummyHash ??= bcrypt.hash(randomToken(), BCRYPT_COST));

  async function issueRefresh(
    userId: string,
    familyId: string,
    userAgent: string | undefined,
  ): Promise<{ id: unknown; issued: IssuedRefresh }> {
    const token = randomToken();
    const expiresAt = new Date(Date.now() + config.refreshTtlMs);
    const doc = await RefreshToken.create({
      userId,
      tokenHash: hashRefresh(token),
      familyId,
      expiresAt,
      userAgent: userAgent?.slice(0, 512) ?? null,
    });
    return { id: doc._id, issued: { token, expiresAt } };
  }

  async function revokeFamily(familyId: string) {
    await RefreshToken.updateMany(
      { familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
  }

  async function revokeAllForUser(userId: string) {
    await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }

  return {
    async register(email: string, password: string): Promise<{ userId: string }> {
      if (await User.exists({ email })) {
        throw new AppError('EMAIL_TAKEN', 409, 'An account with this email already exists');
      }
      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      try {
        const user = await User.create({ email, passwordHash });
        return { userId: user.id as string };
      } catch (err) {
        // Two concurrent registrations: the unique index decides.
        if (err instanceof mongo.MongoServerError && err.code === 11000) {
          throw new AppError('EMAIL_TAKEN', 409, 'An account with this email already exists');
        }
        throw err;
      }
    },

    async login(
      email: string,
      password: string,
      userAgent?: string,
      ip = '',
    ): Promise<Session & Pick<LoginResponse, 'hasUploads'>> {
      const wait = await backoff.waitMs(email, ip);
      if (wait > 0) {
        const minutes = Math.ceil(wait / 60_000);
        throw new AppError(
          'RATE_LIMITED',
          429,
          `Too many attempts — try again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}`,
          { retryAfterSeconds: Math.ceil(wait / 1000) },
        );
      }
      const user = await User.findOne({ email });
      const ok = await bcrypt.compare(password, user?.passwordHash ?? (await getDummyHash()));
      if (!user || !ok) {
        await backoff.recordFailure(email, ip);
        throw invalidCredentials();
      }
      await backoff.recordSuccess(email);

      user.lastLoginAt = new Date();
      await user.save();

      const userId = user.id as string;
      const [accessToken, { issued }, hasUploads] = await Promise.all([
        signAccessToken(config.accessSecret, userId, config.accessTtlMs, user.authVersion ?? 0),
        issueRefresh(userId, newFamilyId(), userAgent),
        UploadBatch.exists({ userId: user._id }).then(Boolean),
      ]);
      return { accessToken, refresh: issued, hasUploads };
    },

    /**
     * Rotates a refresh token. The old token is consumed atomically, so two
     * concurrent uses cannot both succeed; presenting a consumed token again is
     * treated as theft and revokes the whole family (§5.2).
     */
    async refresh(token: string, userAgent?: string): Promise<Session> {
      const tokenHash = hashRefresh(token);
      const now = new Date();
      const consumed = await RefreshToken.findOneAndUpdate(
        { tokenHash, revokedAt: null, replacedBy: null, expiresAt: { $gt: now } },
        { $set: { revokedAt: now, rotatedAt: now } },
        { returnDocument: 'before' },
      );

      if (!consumed) {
        const known = await RefreshToken.findOne({ tokenHash });
        if (
          known?.rotatedAt &&
          now.getTime() - known.rotatedAt.getTime() < REFRESH_REUSE_GRACE_MS
        ) {
          throw new RefreshSupersededError();
        }
        if (known && (known.replacedBy || known.revokedAt)) {
          logger.warn({ userId: String(known.userId) }, 'refresh token reuse — family revoked');
          await revokeFamily(known.familyId);
        }
        throw invalidRefresh();
      }

      const userId = String(consumed.userId);
      const user = await User.findById(consumed.userId, { authVersion: 1 }).lean();
      if (!user) throw invalidRefresh();

      const next = await issueRefresh(userId, consumed.familyId, userAgent);
      await RefreshToken.updateOne({ _id: consumed._id }, { $set: { replacedBy: next.id } });
      const accessToken = await signAccessToken(
        config.accessSecret,
        userId,
        config.accessTtlMs,
        user.authVersion ?? 0,
      );
      return { accessToken, refresh: next.issued };
    },

    /** Revokes the session family server-side. Unknown or missing tokens are a no-op. */
    async logout(token: string | undefined): Promise<void> {
      if (!token) return;
      const known = await RefreshToken.findOne({ tokenHash: hashRefresh(token) });
      if (known) await revokeFamily(known.familyId);
    },

    /** Always resolves the same way whether or not the email exists (no enumeration). */
    /**
     * SEC-6: only the lookup happens before the 202, so known and unknown
     * emails take the same time to answer. Issuing the token and sending the
     * email run in the background, one at a time per user, so a newer link
     * always replaces an older one.
     */
    async forgotPassword(email: string): Promise<void> {
      const user = await User.findOne({ email }, { email: 1 }).lean();
      if (!user) return;
      const userId = user._id;
      background.run(`reset:${String(userId)}`, 'password-reset-email', async () => {
        await EmailToken.deleteMany({ userId, kind: 'reset', usedAt: null });
        const token = randomToken();
        await EmailToken.create({
          userId,
          kind: 'reset',
          tokenHash: sha256(token),
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        });

        // Fragment, not query string: the token never reaches a server log or Referer header.
        const link = `${config.appUrl.replace(/\/$/, '')}/reset-password#token=${token}`;
        await sendSafely(
          mailer,
          {
            to: user.email,
            subject: 'Reset your Kavo password',
            text:
              `Someone asked to reset the password for this Kavo account.\n\n` +
              `Reset it here (link valid for 30 minutes, usable once):\n${link}\n\n` +
              `If this wasn't you, ignore this email — your password stays the same.`,
          },
          logger,
        );
      });
    },

    /** Single-use, 30-minute token; success signs the user out everywhere (§9.3). */
    async resetPassword(token: string, password: string): Promise<void> {
      const now = new Date();
      const used = await EmailToken.findOneAndUpdate(
        { tokenHash: sha256(token), kind: 'reset', usedAt: null, expiresAt: { $gt: now } },
        { $set: { usedAt: now } },
      );
      if (!used) throw invalidReset();

      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      // ACC-1: a new session generation ends every outstanding access token too.
      const updated = await User.updateOne(
        { _id: used.userId },
        { $set: { passwordHash }, $inc: { authVersion: 1 } },
      );
      if (updated.matchedCount === 0) throw invalidReset();
      forgetSessions(String(used.userId));
      await revokeAllForUser(String(used.userId));
    },

    /**
     * §9.3: a password change revokes every session, then starts a new one here
     * so this device stays signed in. A wrong current password changes nothing.
     */
    async changePassword(
      userId: string,
      currentPassword: string,
      newPassword: string,
      userAgent?: string,
    ): Promise<Session> {
      const user = isValidObjectId(userId) ? await User.findById(userId) : null;
      if (!user) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
      if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
        throw new AppError('INVALID_CREDENTIALS', 400, 'Your current password is incorrect', {
          fields: [{ path: 'currentPassword', message: 'Your current password is incorrect' }],
        });
      }
      user.passwordHash = await bcrypt.hash(newPassword, BCRYPT_COST);
      // ACC-1: other devices' access tokens end with the old generation.
      user.authVersion = (user.authVersion ?? 0) + 1;
      await user.save();
      forgetSessions(userId);
      await revokeAllForUser(userId);
      await EmailToken.deleteMany({ userId: user._id, usedAt: null });
      const [accessToken, { issued }] = await Promise.all([
        signAccessToken(config.accessSecret, userId, config.accessTtlMs, user.authVersion),
        issueRefresh(userId, newFamilyId(), userAgent),
      ]);
      return { accessToken, refresh: issued };
    },

    async getMe(userId: string): Promise<MeResponse> {
      const user = isValidObjectId(userId) ? await User.findById(userId) : null;
      if (!user) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
      return {
        userId: user.id as string,
        email: user.email,
        prefs: {
          hideAmounts: user.prefs?.hideAmounts ?? false,
          privacyNoticeVersion: user.prefs?.privacyNoticeVersion ?? null,
        },
        onboarding: { completedAt: user.onboarding?.completedAt?.toISOString() ?? null },
      };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
