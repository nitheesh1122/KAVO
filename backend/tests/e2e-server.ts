/**
 * Test-only API for Playwright E2E (never deployed): the real app against an
 * in-memory MongoDB, with a memory mailer whose outbox is readable at
 * `GET /__e2e/outbox?to=<email>` so the reset flow can be driven end to end.
 */
import express from 'express';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';

import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { createUploadQueue } from '../src/jobs/uploadQueue.js';
import { createBackgroundTasks } from '../src/services/background.js';
import { createMemoryMailer } from '../src/services/email.js';
import { createDecisionLayer } from '../src/services/jev/decisionLayer.js';
import { createUploadService } from '../src/services/upload.js';
import { TEST_ENV_SOURCE } from './helpers/env.js';

const port = Number(process.env.KAVO_E2E_API_PORT ?? 4100);
const appUrl = process.env.KAVO_E2E_APP_URL ?? 'http://localhost:4173';

const mongo = await MongoMemoryServer.create();
await mongoose.connect(mongo.getUri(), { dbName: 'kavo-e2e' });
await Promise.all(Object.values(mongoose.models).map((m) => m.init()));

const mailer = createMemoryMailer();
const env = loadEnv({
  ...TEST_ENV_SOURCE,
  PORT: String(port),
  APP_URL: appUrl,
  CORS_ORIGIN: appUrl,
});

// No TypeSafe key in E2E: every decision is unavailable, exercising the review path.
const logger = createLogger('warn');
const decisionLayer = createDecisionLayer({
  config: { configured: false, model: 'jev-latest', timeoutMs: 1000 },
  logger,
});
const queueRef: { enqueue: (id: string) => void } = { enqueue: () => undefined };
const uploads = createUploadService({
  decisionLayer,
  logger,
  enqueue: (id) => queueRef.enqueue(id),
  maxBytes: env.UPLOAD_MAX_MB * 1024 * 1024,
});
queueRef.enqueue = createUploadQueue(uploads.processBatch, logger).enqueue;

const server = express();
// Reset emails are sent in the background (SEC-6): the outbox waits for them.
const background = createBackgroundTasks(logger);
server.get('/__e2e/outbox', async (req, res) => {
  await background.idle();
  const to = typeof req.query.to === 'string' ? req.query.to.toLowerCase() : undefined;
  res.json({ data: mailer.outbox.filter((m) => !to || m.to === to) });
});
server.use(
  createApp({
    env,
    logger,
    mailer,
    decisionLayer,
    uploads,
    background,
    // The suite signs in far more than 10×/min from one IP; the real limit is
    // covered by the integration tests (tests/integration/auth.test.ts).
    rateLimits: {
      globalPerMinute: 10_000,
      loginPerMinute: 10_000,
      uploadsPerHour: 10_000,
      forgotPasswordPer15Min: 10_000,
      registerPerMinute: 10_000,
      credentialPerMinute: 10_000,
    },
  }),
);

const http = server.listen(port, () => {
  console.log(`Kavo E2E API on http://localhost:${port}`);
});

const shutdown = async () => {
  http.close();
  await mongoose.disconnect();
  await mongo.stop();
  process.exit(0);
};
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
