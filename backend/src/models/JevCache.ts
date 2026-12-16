import { model, Schema, type InferSchemaType } from 'mongoose';

/** §5.8 `jevcache` — answers keyed by hash(model, questionSetVersion, canonical state). */
const jevCacheSchema = new Schema(
  {
    hash: { type: String, required: true, unique: true },
    questionSetVersion: { type: String, required: true },
    answers: { type: Schema.Types.Mixed, required: true },
    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      costUsd: { type: Number, default: 0 },
    },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true, strict: 'throw', collection: 'jevcache' },
);

export type JevCacheAttrs = InferSchemaType<typeof jevCacheSchema>;
export const JevCache = model('JevCache', jevCacheSchema);
