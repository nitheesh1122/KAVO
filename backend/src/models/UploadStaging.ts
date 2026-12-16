import { model, Schema, type InferSchemaType } from 'mongoose';

const DAY_SEC = 24 * 60 * 60;

/**
 * Parsed rows of a batch waiting to be processed (DECISIONS.md A12). The raw
 * file never touches disk (§9.4); only the parsed cells are kept here, so a
 * batch paused at `needs_confirmation` can resume. Deleted as soon as the batch
 * finishes, and by TTL after 24 hours regardless.
 */
const uploadStagingSchema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, ref: 'UploadBatch', required: true, unique: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    headers: { type: [String], required: true },
    rows: {
      type: [{ _id: false, line: { type: Number, required: true }, cells: { type: [String] } }],
      required: true,
    },
    createdAt: { type: Date, default: () => new Date(), expires: DAY_SEC },
  },
  { strict: 'throw', collection: 'uploadstaging' },
);

export type UploadStagingAttrs = InferSchemaType<typeof uploadStagingSchema>;
export const UploadStaging = model('UploadStaging', uploadStagingSchema);
