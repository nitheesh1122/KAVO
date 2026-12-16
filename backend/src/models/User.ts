import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

/** §5.1 `users`. */
const userSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    prefs: {
      hideAmounts: { type: Boolean, required: true, default: false },
    },
    onboarding: {
      completedAt: { type: Date, default: null },
    },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true, strict: 'throw' },
);

export type UserAttrs = InferSchemaType<typeof userSchema>;
export type UserDoc = HydratedDocument<UserAttrs>;
export const User = model('User', userSchema);
