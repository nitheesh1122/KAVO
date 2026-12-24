import { createApp } from './app.js';
import { connectDb } from './config/db.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { safeError } from './config/logger.js';
import { scheduleMetricsJob } from './jobs/metrics.js';
import { RETRY_INTERVAL_MS, scheduleRetryJob } from './jobs/retryPending.js';
import {
  createUploadQueue,
  recoverStaleBatches,
  scheduleBatchSweeper,
} from './jobs/uploadQueue.js';
import { createConsoleMailer } from './services/email.js';
import { createMetricsRegistry } from './services/observability/registry.js';
import { acquireJobLock } from './services/sharedState/jobLock.js';
import { loadJevConfig } from './services/jev/config.js';
import { createDecisionLayer } from './services/jev/decisionLayer.js';
import { createRetryService } from './services/retryPending.js';
import { createUploadService } from './services/upload.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);

await connectDb(env.MONGODB_URI);

const decisionLayer = createDecisionLayer({ config: loadJevConfig(), logger });
await decisionLayer.init();

// The service and its queue refer to each other: the service enqueues, the queue runs it.
const queueRef: { enqueue: (batchId: string) => void } = { enqueue: () => undefined };
const uploads = createUploadService({
  decisionLayer,
  logger,
  enqueue: (batchId) => queueRef.enqueue(batchId),
  maxBytes: env.UPLOAD_MAX_MB * 1024 * 1024,
});
const queue = createUploadQueue(uploads.processBatch, logger);
queueRef.enqueue = queue.enqueue;

const metrics = createMetricsRegistry();
metrics.gauge('kavo_upload_queue_size', 'Upload batches waiting or running here', queue.size);

const app = createApp({
  env,
  logger,
  mailer: createConsoleMailer(env.EMAIL_FROM),
  decisionLayer,
  uploads,
  metrics,
});

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, jev: decisionLayer.breakerStatus() },
    'Kavo API listening',
  );
});

const recovered = await recoverStaleBatches(queue.enqueue);
if (recovered > 0) logger.info({ recovered }, 'requeued unfinished upload batches');
// SCAL-1: every minute, take back batches whose instance stopped (no heartbeat).
scheduleBatchSweeper(queue.enqueue, logger);

const MINUTE_MS = 60_000;

// §10.1: rows left undecided during an outage are re-asked every 15 minutes, by
// one instance at a time (SCAL-1 lease, held a little under one interval).
scheduleRetryJob(createRetryService({ decisionLayer, logger }), logger, {
  shouldRun: () => acquireJobLock('retry-pending', RETRY_INTERVAL_MS - MINUTE_MS),
});

// §10.3: the correction-rate KPI, once a day across the fleet.
scheduleMetricsJob(logger, {
  shouldRun: () => acquireJobLock('correction-rate', 23 * 60 * MINUTE_MS),
});

// SCAL-1: the Jev cost cap counts every instance's spend, re-read each minute.
setInterval(() => {
  decisionLayer.syncSpend().catch((err: unknown) => {
    logger.warn({ err: safeError(err) }, 'jev spend sync failed');
  });
}, MINUTE_MS).unref();
