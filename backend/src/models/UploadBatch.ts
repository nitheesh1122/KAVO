import { model, Schema, type InferSchemaType } from 'mongoose';

export const UPLOAD_STATUSES = [
  'queued',
  'processing',
  'needs_confirmation',
  'done',
  'failed',
] as const;

/**
 * §5.4 `uploadbatches`. Defined in Phase A because login reports `hasUploads`;
 * the upload pipeline that writes it lands in Phase B.
 */
const uploadBatchSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    filename: { type: String, required: true },
    fileSize: { type: Number, required: true },
    status: { type: String, enum: UPLOAD_STATUSES, required: true, default: 'queued' },
    failureCode: { type: String, default: null },
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    mappingConfidence: { type: Schema.Types.Mixed, default: {} },
    dateFormat: { type: String, enum: ['DD/MM/YYYY', 'MM/DD/YYYY'], default: null },
    counts: {
      total: { type: Number, default: 0 },
      imported: { type: Number, default: 0 },
      duplicates: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
    },
    decisionStats: {
      calls: { type: Number, default: 0 },
      cacheHits: { type: Number, default: 0 },
      costUsd: { type: Number, default: 0 },
      reviewCount: { type: Number, default: 0 },
      degraded: { type: Boolean, default: false },
    },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: 'throw' },
);

uploadBatchSchema.index({ userId: 1, createdAt: -1 });

export type UploadBatchAttrs = InferSchemaType<typeof uploadBatchSchema>;
export const UploadBatch = model('UploadBatch', uploadBatchSchema);
