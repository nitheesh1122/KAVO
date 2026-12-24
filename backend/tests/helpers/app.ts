import type { Response } from 'supertest';

import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/config/logger.js';
import { createUploadQueue } from '../../src/jobs/uploadQueue.js';
import type { RateLimits } from '../../src/middleware/rateLimit.js';
import { createBackgroundTasks } from '../../src/services/background.js';
import { createMemoryMailer } from '../../src/services/email.js';
import { createDecisionLayer, type DecisionLayer } from '../../src/services/jev/decisionLayer.js';
import { createUploadService } from '../../src/services/upload.js';
import { testEnv } from './env.js';

export interface TestAppOptions {
  env?: Record<string, string>;
  /** Defaults to an unconfigured layer: every decision is unavailable (the no-key path). */
  decisionLayer?: DecisionLayer;
  rateLimits?: RateLimits;
}

export function buildTestApp(options: TestAppOptions = {}) {
  const env = testEnv(options.env);
  const logger = createLogger('silent');
  const mailer = createMemoryMailer();
  const background = createBackgroundTasks(logger);
  const decisionLayer =
    options.decisionLayer ??
    createDecisionLayer({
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
  const queue = createUploadQueue(uploads.processBatch, logger);
  queueRef.enqueue = queue.enqueue;

  const app = createApp({
    env,
    logger,
    mailer,
    decisionLayer,
    uploads,
    background,
    ...(options.rateLimits ? { rateLimits: options.rateLimits } : {}),
  });
  /** Waits until every queued upload job and background task (reset emails) has finished. */
  const drain = async () => {
    await queue.onIdle();
    await background.idle();
  };
  /** Waits for background tasks only, such as the reset email after forgot-password. */
  const settle = () => background.idle();
  return { app, env, mailer, uploads, drain, settle, enqueue: queue.enqueue };
}

export interface ParsedCookie {
  name: string;
  value: string;
  attributes: Record<string, string | true>;
}

export function getCookies(res: Response): ParsedCookie[] {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  const lines = header === undefined ? [] : Array.isArray(header) ? header : [header];
  return lines.map((line) => {
    const [pair = '', ...attrs] = line.split(';').map((p) => p.trim());
    const eq = pair.indexOf('=');
    const attributes: Record<string, string | true> = {};
    for (const attr of attrs) {
      const i = attr.indexOf('=');
      if (i === -1) attributes[attr.toLowerCase()] = true;
      else attributes[attr.slice(0, i).toLowerCase()] = attr.slice(i + 1);
    }
    return { name: pair.slice(0, eq), value: decodeURIComponent(pair.slice(eq + 1)), attributes };
  });
}

export function getCookie(res: Response, name: string): ParsedCookie | undefined {
  return getCookies(res).find((c) => c.name === name);
}
