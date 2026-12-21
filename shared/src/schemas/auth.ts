import { z } from 'zod';

import { PASSWORD_DENYLIST } from '../constants/passwordDenylist.js';

/** bcrypt only reads the first 72 bytes of a password (§9.3). */
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_MIN_LENGTH = 8;

/** Emails are compared and stored trimmed and lower-cased (§5.1). */
export const emailSchema = z
  .string({ error: 'Enter your email address' })
  .trim()
  .toLowerCase()
  .min(1, 'Enter your email address')
  .max(254, 'Email address is too long')
  .pipe(z.email('Enter a valid email address'));

const denylist = new Set(PASSWORD_DENYLIST.map((p) => p.toLowerCase()));

/** UTF-8 byte length, computed without TextEncoder so this package stays runtime-neutral. */
function utf8ByteLength(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const cp = char.codePointAt(0) ?? 0;
    bytes += cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
  }
  return bytes;
}

/** One message per password rule, shared so forms can show a live checklist (§9.3). */
export const PASSWORD_MESSAGES = {
  tooShort: `Use at least ${PASSWORD_MIN_LENGTH} characters`,
  tooLong: 'Password is too long',
  needsLetter: 'Include at least one letter',
  needsDigit: 'Include at least one digit',
  tooCommon: 'This password is too common — choose another',
} as const;

/**
 * Deterministic password policy (§9.3): ≥8 characters, ≤72 bytes, at least one
 * letter and one digit, not on the common-password denylist. Each failure has its
 * own message so forms can show specific inline errors.
 */
export const passwordSchema = z.string({ error: 'Enter a password' }).superRefine((value, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
  if (value.length < PASSWORD_MIN_LENGTH) fail(PASSWORD_MESSAGES.tooShort);
  if (utf8ByteLength(value) > PASSWORD_MAX_BYTES) fail(PASSWORD_MESSAGES.tooLong);
  if (!/\p{L}/u.test(value)) fail(PASSWORD_MESSAGES.needsLetter);
  if (!/\p{Nd}/u.test(value)) fail(PASSWORD_MESSAGES.needsDigit);
  if (denylist.has(value.toLowerCase())) fail(PASSWORD_MESSAGES.tooCommon);
});

/** Login accepts any non-empty password: the policy applies when one is set, not checked. */
const loginPasswordSchema = z
  .string({ error: 'Enter your password' })
  .min(1, 'Enter your password')
  .max(1024, 'Password is too long');

export const registerRequestSchema = z.object({ email: emailSchema, password: passwordSchema });
export const loginRequestSchema = z.object({ email: emailSchema, password: loginPasswordSchema });
export const forgotPasswordRequestSchema = z.object({ email: emailSchema });
export const resetPasswordRequestSchema = z.object({
  token: z.string().min(1, 'Reset link is invalid').max(512, 'Reset link is invalid'),
  password: passwordSchema,
});

export const registerResponseSchema = z.object({ userId: z.string() });
export const loginResponseSchema = z.object({
  accessToken: z.string(),
  hasUploads: z.boolean(),
});
export const refreshResponseSchema = z.object({ accessToken: z.string() });

export const userPrefsSchema = z.object({
  hideAmounts: z.boolean(),
  /** `PRIVACY_NOTICE.version` the user accepted before uploading; `null` until then (A15). */
  privacyNoticeVersion: z.number().int().nullable(),
});
export const meResponseSchema = z.object({
  userId: z.string(),
  email: z.string(),
  prefs: userPrefsSchema,
  onboarding: z.object({ completedAt: z.iso.datetime().nullable() }),
});

/** `POST /auth/change-password` (§9.3: a change signs out every other session). */
export const changePasswordRequestSchema = z
  .object({ currentPassword: loginPasswordSchema, newPassword: passwordSchema })
  .refine((b) => b.currentPassword !== b.newPassword, {
    path: ['newPassword'],
    message: 'Choose a password different from your current one',
  });
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;
