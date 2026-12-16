import PQueue from 'p-queue';

import type { Logger } from '../config/logger.js';
import { UploadBatch } from '../models/UploadBatch.js';

/**
 * In-process upload queue (§10.1: p-queue, concurrency 2, single instance v1).
 * A batch id is never queued twice at once; failures are logged, and the batch
 * itself records the outcome (`processBatch` never leaves it `processing`).
 */
export function createUploadQueue(process: (batchId: string) => Promise<void>, logger: Logger) {
  const queue = new PQueue({ concurrency: 2 });
  const pending = new Set<string>();

  return {
    enqueue(batchId: string): void {
      if (pending.has(batchId)) return;
      pending.add(batchId);
      void queue.add(async () => {
        try {
          await process(batchId);
        } catch (err) {
          logger.error(
            { batchId, err: err instanceof Error ? err.message : 'unknown' },
            'upload job crashed',
          );
        } finally {
          pending.delete(batchId);
        }
      });
    },
    onIdle: () => queue.onIdle(),
  };
}

export type UploadQueue = ReturnType<typeof createUploadQueue>;

/**
 * Boot recovery (§10.4 "job crash mid-batch"): batches left `processing` by a
 * previous process go back to `queued`, and every queued batch is re-enqueued.
 * Safe because processing is idempotent (unique dedupe hash).
 */
export async function recoverStaleBatches(enqueue: (batchId: string) => void): Promise<number> {
  await UploadBatch.updateMany({ status: 'processing' }, { $set: { status: 'queued' } });
  const queued = await UploadBatch.find({ status: 'queued' }, { _id: 1 }).lean();
  for (const batch of queued) enqueue(String(batch._id));
  return queued.length;
}
