import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** §5.1 `users`. */
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    prefs: {
      hideAmounts: { type: Boolean, required: true, default: false },
      /** Accepted `PRIVACY_NOTICE.version`; uploads require the current one (DECISIONS.md A15). */
      privacyNoticeVersion: { type: Number, default: null },
    },
    onboarding: {
      completedAt: { type: Date, default: null },
    },
    lastLoginAt: { type: Date, default: null },
    /**
     * Session generation (ACC-1, DECISIONS.md A26). Bumped on password change and
     * reset; access tokens carry it and stop working once it moves on.
     */
    authVersion: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, strict: 'throw' },
);

export type UserAttrs = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserAttrs>;
export const User = model('User', userSchema);
