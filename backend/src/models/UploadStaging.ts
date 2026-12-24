import { model, Schema, type InferSchemaType } from 'mongoose';

const DAY_SEC = 24 * 60 * 60;

/**
 * Parsed rows of a batch waiting to be processed (DECISIONS.md A12, A26). The
 * raw file never touches disk (§9.4); only the parsed cells are kept here, so a
 * batch paused at `needs_confirmation` can resume. Deleted as soon as the batch
 * finishes, and by TTL after 24 hours regardless.
 *
 * UPL-2: rows are split across several documents (`chunk` 0, 1, …) so a large
 * statement can never hit MongoDB's 16 MB document limit. A new collection name
 * keeps the old single-document collection (and its unique `batchId` index) out
 * of the way; anything left there expires by its own TTL.
 */
const uploadStagingSchema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, ref: 'UploadBatch', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    chunk: { type: Number, required: true },
    headers: { type: [String], required: true },
    rows: {
      type: [{ _id: false, line: { type: Number, required: true }, cells: { type: [String] } }],
      required: true,
    },
    createdAt: { type: Date, default: () => new Date(), expires: DAY_SEC },
  },
  { strict: 'throw', collection: 'uploadstagingchunks' },
);

uploadStagingSchema.index({ batchId: 1, chunk: 1 }, { unique: true });
uploadStagingSchema.index({ userId: 1 });

export type UploadStagingAttrs = InferSchemaType<typeof uploadStagingSchema>;
export const UploadStaging = model('UploadStaging', uploadStagingSchema);

/**
 * Upper bound for one chunk's estimated BSON size: a quarter of the 16 MB
 * document limit, leaving ample room for the estimate's slack.
 */
export const STAGING_CHUNK_BYTES = 4 * 1024 * 1024;

/** Rough BSON size of one staged row: per-cell element overhead plus UTF-8 text. */
function estimateRowBytes(cells: readonly string[]): number {
  let bytes = 48; // row object, `line`, array header
  for (const cell of cells) bytes += 16 + cell.length * 3;
  return bytes;
}

/** Splits rows into consecutive chunks that each stay under `maxBytes` (one row minimum). */
export function splitStagingRows<T extends { cells: readonly string[] }>(
  rows: readonly T[],
  maxBytes: number = STAGING_CHUNK_BYTES,
): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const row of rows) {
    const bytes = estimateRowBytes(row.cells);
    if (current.length > 0 && size + bytes > maxBytes) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(row);
    size += bytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}
