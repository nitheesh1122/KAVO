import { createApp } from './app.js';
import { connectDb } from './config/db.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { scheduleMetricsJob } from './jobs/metrics.js';
import { scheduleRetryJob } from './jobs/retryPending.js';
import { createUploadQueue, recoverStaleBatches } from './jobs/uploadQueue.js';
import { createConsoleMailer } from './services/email.js';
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

const app = createApp({
  env,
  logger,
  mailer: createConsoleMailer(env.EMAIL_FROM),
  decisionLayer,
  uploads,
});

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, jev: decisionLayer.breakerStatus() },
    'Kavo API listening',
  );
});

const recovered = await recoverStaleBatches(queue.enqueue);
if (recovered > 0) logger.info({ recovered }, 'requeued unfinished upload batches');

// §10.1: rows left undecided during an outage are re-asked every 15 minutes.
scheduleRetryJob(createRetryService({ decisionLayer, logger }), logger);

// §10.3: the correction-rate KPI, once a day.
scheduleMetricsJob(logger);
