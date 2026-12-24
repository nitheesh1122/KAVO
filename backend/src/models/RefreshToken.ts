import { model, Schema, type InferSchemaType } from 'mongoose';

/**
 * §5.2 `refreshtokens`. Only an HMAC of the token is stored. A rotated token
 * (`replacedBy` set) presented again revokes its whole `familyId`.
 */
const refreshTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    familyId: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    revokedAt: { type: Date, default: null },
    /** When this token was consumed by a rotation (not by logout or theft revocation). */
    rotatedAt: { type: Date, default: null },
    replacedBy: { type: Schema.Types.ObjectId, ref: 'RefreshToken', default: null },
    userAgent: { type: String, default: null, maxlength: 512 },
  },
  { timestamps: true, strict: 'throw' },
);

export type RefreshTokenAttrs = InferSchemaType<typeof refreshTokenSchema>;
export const RefreshToken = model('RefreshToken', refreshTokenSchema);
