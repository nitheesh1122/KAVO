import { DATE_ORDERS, FILE_ERROR_CODES, ROW_ERROR_CODES, UPLOAD_STATUSES } from '@kavo/shared';
import { type HydratedDocument, model, Schema, type InferSchemaType } from 'mongoose';

export { UPLOAD_STATUSES };

/** Why a batch is waiting for the user (shown on the confirmation screen). */
export const CONFIRMATION_REASONS = [
  'MAPPING_UNCERTAIN',
  'MAPPING_UNAVAILABLE',
  'DATE_AMBIGUOUS',
  'DATE_CONFLICTING',
] as const;

/** Batch-level failures beyond the file checks (§6 codes are for HTTP; these are batch states). */
export const BATCH_FAILURE_CODES = [
  ...FILE_ERROR_CODES,
  'NO_VALID_ROWS',
  'STAGING_EXPIRED',
  'PROCESSING_ERROR',
] as const;
export type BatchFailureCode = (typeof BATCH_FAILURE_CODES)[number];

/**
 * §5.4 `uploadbatches`. Records the header fingerprint and parse metadata, never
 * the raw file (§9.4).
 */
const uploadBatchSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    filename: { type: String, required: true, maxlength: 255 },
    fileSize: { type: Number, required: true },
    encoding: { type: String, default: null },
    headerFingerprint: { type: String, default: null },
    /** Preset layout the file matched (A21), or null when D1 or the user mapped it. */
    layoutId: { type: String, default: null },
    /** D7 near-duplicate check still owed (Jev was unavailable); the retry job runs it. */
    duplicateCheckPending: { type: Boolean, default: false },
    headers: { type: [String], default: [] },
    status: { type: String, enum: UPLOAD_STATUSES, required: true, default: 'queued' },
    failureCode: { type: String, enum: [...BATCH_FAILURE_CODES, null], default: null },
    confirmationReasons: { type: [{ type: String, enum: CONFIRMATION_REASONS }], default: [] },
    /** Suggested (D1) or confirmed mapping: canonical field → header name. */
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    mappingConfidence: { type: Schema.Types.Mixed, default: {} },
    mappingConfirmedByUser: { type: Boolean, default: false },
    dateFormat: { type: String, enum: [...DATE_ORDERS, null], default: null },
    counts: {
      total: { type: Number, default: 0 },
      imported: { type: Number, default: 0 },
      duplicates: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
    },
    /** First rows that could not be imported, with reasons (§9.4: first 20). */
    rowErrors: {
      type: [
        {
          _id: false,
          line: { type: Number, required: true },
          code: { type: String, enum: ROW_ERROR_CODES, required: true },
          column: { type: String, default: null },
        },
      ],
      default: [],
    },
    decisionStats: {
      calls: { type: Number, default: 0 },
      cacheHits: { type: Number, default: 0 },
      costUsd: { type: Number, default: 0 },
      reviewCount: { type: Number, default: 0 },
      degraded: { type: Boolean, default: false },
    },
    startedAt: { type: Date, default: null },
    /** Refreshed while an instance works on the batch; a stale one marks a crashed worker (SCAL-1). */
    heartbeatAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true, strict: 'throw' },
);

uploadBatchSchema.index({ userId: 1, createdAt: -1 });
uploadBatchSchema.index({ status: 1, updatedAt: 1 });
// PERF-1: batches that still owe a D7 near-duplicate check (retry job).
uploadBatchSchema.index(
  { duplicateCheckPending: 1 },
  { name: 'duplicate_check_owed', partialFilterExpression: { duplicateCheckPending: true } },
);

export type UploadBatchAttrs = InferSchemaType<typeof uploadBatchSchema>;
export type UploadBatchDoc = HydratedDocument<UploadBatchAttrs>;
export const UploadBatch = model('UploadBatch', uploadBatchSchema);
