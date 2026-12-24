import { z } from 'zod';

import { PRIVACY_NOTICE } from '../constants/privacy.js';

/**
 * `PATCH /me/prefs` (DECISIONS.md A15). Only the current privacy notice version
 * can be accepted; at least one preference must be present.
 */
export const updatePrefsRequestSchema = z
  .strictObject({
    hideAmounts: z.boolean().optional(),
    privacyNoticeVersion: z
      .literal(PRIVACY_NOTICE.version, { error: 'Accept the current privacy notice' })
      .optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'Nothing to update' });
export type UpdatePrefsRequest = z.infer<typeof updatePrefsRequestSchema>;

/**
 * `DELETE /me` (SEC-5, DECISIONS.md A26): deleting the account is irreversible,
 * so the current password is checked again even inside a valid session.
 */
export const deleteAccountRequestSchema = z.strictObject({
  currentPassword: z
    .string({ error: 'Enter your password' })
    .min(1, 'Enter your password')
    .max(1024, 'Password is too long'),
});
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;
