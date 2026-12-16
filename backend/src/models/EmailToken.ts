import { model, Schema, type InferSchemaType } from 'mongoose';

/** §5.3 `emailtokens` — password reset only (verification is out of v1). Hashed, single-use. */
const emailTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['reset'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: 'throw' },
);

export type EmailTokenAttrs = InferSchemaType<typeof emailTokenSchema>;
export const EmailToken = model('EmailToken', emailTokenSchema);
