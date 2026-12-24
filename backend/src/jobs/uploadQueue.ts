import PQueue from 'p-queue';

import { type Logger, safeError } from '../config/logger.js';
import { UploadBatch } from '../models/UploadBatch.js';

/**
 * SCAL-1 (DECISIONS.md A29): an instance refreshes `heartbeatAt` while it works
 * on a batch. A `processing` batch whose heartbeat is older than `STALE_MS`
 * belongs to an instance that died, and any instance may take it back.
 */
export const BATCH_LEASE = {
  heartbeatMs: 30_000,
  staleMs: 2 * 60_000,
  sweepMs: 60_000,
} as const;

/**
 * In-process upload queue (§10.1: p-queue, concurrency 2). A batch id is never
 * queued twice at once in one process, and the atomic `queued → processing`
 * claim in `processBatch` stops two instances working on the same batch.
 * Failures are logged, and the batch itself records the outcome.
 */
export function createUploadQueue(
  process: (batchId: string) => Promise<void>,
  logger: Logger,
  { heartbeatMs = BATCH_LEASE.heartbeatMs as number } = {},
) {
  const queue = new PQueue({ concurrency: 2 });
  const pending = new Set<string>();

  const beat = (batchId: string) =>
    UploadBatch.updateOne(
      { _id: batchId, status: 'processing' },
      { $set: { heartbeatAt: new Date() } },
    ).catch((err: unknown) => {
      logger.warn({ batchId, err: safeError(err) }, 'batch heartbeat failed');
    });

  return {
    enqueue(batchId: string): void {
      if (pending.has(batchId)) return;
      pending.add(batchId);
      void queue.add(async () => {
        const heartbeat = setInterval(() => void beat(batchId), heartbeatMs);
        heartbeat.unref();
        try {
          await process(batchId);
        } catch (err) {
          logger.error({ batchId, err: safeError(err) }, 'upload job crashed');
        } finally {
          clearInterval(heartbeat);
          pending.delete(batchId);
        }
      });
    },
    onIdle: () => queue.onIdle(),
    /** Batches waiting or running in this process (OBS-1 gauge). */
    size: () => pending.size,
  };
}

export type UploadQueue = ReturnType<typeof createUploadQueue>;

/**
 * Recovery (§10.4 "job crash mid-batch"), run at boot and then every minute:
 * batches whose worker stopped sending heartbeats go back to `queued`, and every
 * queued batch is offered to this instance's queue. Batches another live
 * instance is working on are left alone. Safe because processing is idempotent
 * (unique dedupe hash) and the claim is atomic.
 */
export async function recoverStaleBatches(
  enqueue: (batchId: string) => void,
  { staleMs = BATCH_LEASE.staleMs, now = new Date() } = {},
): Promise<number> {
  const stale = new Date(now.getTime() - staleMs);
  await UploadBatch.updateMany(
    {
      status: 'processing',
      heartbeatAt: { $not: { $gt: stale } },
      startedAt: { $not: { $gt: stale } },
    },
    { $set: { status: 'queued' } },
  );
  const queued = await UploadBatch.find({ status: 'queued' }, { _id: 1 }).lean();
  for (const batch of queued) enqueue(String(batch._id));
  return queued.length;
}

/** Runs `recoverStaleBatches` every minute so any instance picks up orphaned work. */
export function scheduleBatchSweeper(
  enqueue: (batchId: string) => void,
  logger: Logger,
  { intervalMs = BATCH_LEASE.sweepMs } = {},
) {
  const timer = setInterval(() => {
    recoverStaleBatches(enqueue).catch((err: unknown) => {
      logger.error({ err: safeError(err) }, 'batch sweep failed');
    });
  }, intervalMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
