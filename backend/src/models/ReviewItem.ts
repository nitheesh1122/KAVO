import { model, Schema, type InferSchemaType } from 'mongoose';

export const REVIEW_TYPES = ['category', 'mapping', 'duplicate'] as const;
export const REVIEW_ITEM_STATUSES = ['pending', 'resolved', 'dismissed'] as const;
export const REVIEW_REASONS = [
  'LOW_CONFIDENCE',
  'MEDIUM_CONFIDENCE',
  'JEV_UNAVAILABLE',
  'MAPPING_UNCERTAIN',
  'DATE_AMBIGUOUS',
  'NEAR_DUPLICATE',
] as const;

/** §5.6 `reviewitems` — the dedicated review collection (decision 6). */
const reviewItemSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: REVIEW_TYPES, required: true },
    transactionId: { type: Schema.Types.ObjectId, ref: 'Transaction', default: null },
    batchId: { type: Schema.Types.ObjectId, ref: 'UploadBatch', default: null },
    status: { type: String, enum: REVIEW_ITEM_STATUSES, required: true, default: 'pending' },
    confidence: { type: Number, min: 0, max: 1, default: null },
    candidates: {
      type: [{ _id: false, value: { type: String, required: true }, probability: Number }],
      default: [],
    },
    reason: { type: String, enum: REVIEW_REASONS, required: true },
    resolution: {
      type: new Schema(
        { value: String, by: { type: String, enum: ['user', 'jev'] }, at: Date },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true, strict: 'throw' },
);

reviewItemSchema.index({ userId: 1, status: 1, createdAt: -1 });
reviewItemSchema.index({ transactionId: 1 });
reviewItemSchema.index({ batchId: 1 });

export type ReviewItemAttrs = InferSchemaType<typeof reviewItemSchema>;
export const ReviewItem = model('ReviewItem', reviewItemSchema);
