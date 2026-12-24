import type { UpdatePrefsRequest } from '@kavo/shared';
import bcrypt from 'bcryptjs';
import { isValidObjectId } from 'mongoose';

import { AppError } from '../errors.js';
import { Budget } from '../models/Budget.js';
import { EmailToken } from '../models/EmailToken.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { ReviewItem } from '../models/ReviewItem.js';
import { Transaction } from '../models/Transaction.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { UploadStaging } from '../models/UploadStaging.js';
import { User } from '../models/User.js';
import type { SessionValidator } from './sessions.js';

const signedOut = () => new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');

/** Account-level state of the signed-in user (DECISIONS.md A15, A16). */
export function createMeService(options: { sessions?: SessionValidator } = {}) {
  return {
    /** Applies only the fields present; the schema already restricts the values. */
    async updatePrefs(userId: string, input: UpdatePrefsRequest): Promise<void> {
      const $set: Record<string, unknown> = {};
      if (input.hideAmounts !== undefined) $set['prefs.hideAmounts'] = input.hideAmounts;
      if (input.privacyNoticeVersion !== undefined) {
        $set['prefs.privacyNoticeVersion'] = input.privacyNoticeVersion;
      }
      const result = isValidObjectId(userId)
        ? await User.updateOne({ _id: userId }, { $set })
        : null;
      if (!result || result.matchedCount === 0) throw signedOut();
    },

    /**
     * Ends first-run onboarding once a statement has finished importing. The
     * first completion time is kept; repeating the call changes nothing.
     */
    async completeOnboarding(userId: string): Promise<void> {
      if (!isValidObjectId(userId)) throw signedOut();
      const finished = await UploadBatch.exists({ userId, status: 'done' });
      if (!finished) {
        throw new AppError(
          'VALIDATION_FAILED',
          409,
          'Finish importing a statement before completing setup',
        );
      }
      const user = await User.findById(userId, { onboarding: 1 });
      if (!user) throw signedOut();
      if (user.onboarding?.completedAt) return;
      await User.updateOne(
        { _id: userId, 'onboarding.completedAt': null },
        { $set: { 'onboarding.completedAt': new Date() } },
      );
    },

    /**
     * §3 flow F / §9.6: deletes the account and everything that belongs to it.
     * Sessions go first so no request can use them mid-deletion; the user row
     * goes last so a retry after a partial failure still finds the account.
     * `jevcache` and `jevdecisions` hold no user id or identity: telemetry keeps
     * a digest of what was asked and only answer types and confidences
     * (PRIV-2). The cache keeps answers for at most 30 days, keyed by a hash
     * of masked input, and expires on its own TTL.
     */
    async deleteAccount(userId: string, currentPassword: string): Promise<void> {
      if (!isValidObjectId(userId)) throw signedOut();
      // SEC-5: an irreversible deletion re-checks the password, not just the session.
      const user = await User.findById(userId, { passwordHash: 1 }).lean();
      if (!user) throw signedOut();
      if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
        throw new AppError('INVALID_CREDENTIALS', 400, 'Your password is incorrect', {
          fields: [{ path: 'currentPassword', message: 'Your password is incorrect' }],
        });
      }
      const owner = { userId };
      await RefreshToken.deleteMany(owner);
      await EmailToken.deleteMany(owner);
      await UploadStaging.deleteMany(owner);
      await ReviewItem.deleteMany(owner);
      await Transaction.deleteMany(owner);
      await Budget.deleteMany(owner);
      await UploadBatch.deleteMany(owner);
      const removed = await User.deleteOne({ _id: userId });
      // ACC-1: outstanding access tokens stop working now, not when they expire.
      options.sessions?.forget(userId);
      if (removed.deletedCount === 0) throw signedOut();
    },
  };
}

export type MeService = ReturnType<typeof createMeService>;
