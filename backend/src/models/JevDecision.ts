import { model, Schema, type InferSchemaType } from 'mongoose';

const NINETY_DAYS_SEC = 90 * 24 * 60 * 60;

/**
 * §5.9 `jevdecisions` — audit + telemetry. `stateDigest` is a hash: no raw
 * financial content and no user identity is ever stored here.
 */
const jevDecisionSchema = new Schema(
  {
    source: { type: String, enum: ['app', 'job'], required: true },
    questionIds: { type: [String], required: true },
    stateDigest: { type: String, required: true },
    answers: { type: Schema.Types.Mixed, required: true },
    confidence: { type: Number, default: null },
    latencyMs: { type: Number, required: true },
    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      costUsd: { type: Number, default: 0 },
    },
    createdAt: { type: Date, default: () => new Date(), expires: NINETY_DAYS_SEC },
  },
  { strict: 'throw', collection: 'jevdecisions' },
);

export type JevDecisionAttrs = InferSchemaType<typeof jevDecisionSchema>;
export const JevDecision = model('JevDecision', jevDecisionSchema);
