import type { UpdatePrefsRequest } from '@kavo/shared';
import { isValidObjectId } from 'mongoose';

import { AppError } from '../errors.js';
import { UploadBatch } from '../models/UploadBatch.js';
import { User } from '../models/User.js';

const signedOut = () => new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');

/** Account-level state of the signed-in user (DECISIONS.md A15, A16). */
export function createMeService() {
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
  };
}

export type MeService = ReturnType<typeof createMeService>;
