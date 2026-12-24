/**
 * SCAL-1, OBS-1 and the CRIT-1 groundwork (DECISIONS.md A29): several API
 * instances can share one database safely, operations get metrics, and email
 * sends are retried. No external service is involved.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/config/logger.js';
import { createUploadQueue, recoverStaleBatches } from '../../src/jobs/uploadQueue.js';
import { UploadBatch } from '../../src/models/UploadBatch.js';
import { withRetries } from '../../src/services/email.js';
import { createBreaker } from '../../src/services/jev/breaker.js';
import { createDecisionLayer } from '../../src/services/jev/decisionLayer.js';
import type { Telemetry } from '../../src/services/jev/telemetry.js';
import { acquireJobLock } from '../../src/services/sharedState/jobLock.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { CONFIGURED } from '../helpers/jev.js';

useTestDb();

const logger = createLogger('silent');
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const newBatch = (extra: Record<string, unknown> = {}) =>
  UploadBatch.create({ userId: new Types.ObjectId(), filename: 'a.csv', fileSize: 10, ...extra });

describe('upload batches across instances (SCAL-1)', () => {
  it('leaves a batch another live instance is processing alone', async () => {
    const live = await newBatch({
      status: 'processing',
      startedAt: new Date(),
      heartbeatAt: new Date(),
    });
    const dead = await newBatch({
      status: 'processing',
      startedAt: new Date(0),
      heartbeatAt: new Date(0),
    });
    const offered: string[] = [];
    await recoverStaleBatches((id) => offered.push(id));

    expect(offered).toEqual([String(dead._id)]);
    expect((await UploadBatch.findById(live._id).lean())?.status).toBe('processing');
    expect((await UploadBatch.findById(dead._id).lean())?.status).toBe('queued');
  });

  it('keeps the heartbeat fresh while a batch is being worked on', async () => {
    const batch = await newBatch({ status: 'processing', heartbeatAt: new Date(0) });
    const queue = createUploadQueue(() => sleep(120), logger, { heartbeatMs: 25 });
    queue.enqueue(String(batch._id));
    await queue.onIdle();
    const after = await UploadBatch.findById(batch._id).lean();
    expect(after?.heartbeatAt?.getTime()).toBeGreaterThan(Date.now() - 5_000);
  });
});

describe('scheduled-job leases (SCAL-1)', () => {
  it('lets one instance run a job per lease and hands over after expiry', async () => {
    const t0 = new Date('2026-12-23T10:00:00Z');
    expect(await acquireJobLock('retry', 60_000, { owner: 'a', now: t0 })).toBe(true);
    expect(await acquireJobLock('retry', 60_000, { owner: 'b', now: t0 })).toBe(false);
    // The holder renews its own lease.
    expect(await acquireJobLock('retry', 60_000, { owner: 'a', now: t0 })).toBe(true);

    const later = new Date(t0.getTime() + 61_000);
    expect(await acquireJobLock('retry', 60_000, { owner: 'b', now: later })).toBe(true);
    expect(await acquireJobLock('retry', 60_000, { owner: 'a', now: later })).toBe(false);
  });

  it('never grants the same lease twice when instances race', async () => {
    const now = new Date();
    const results = await Promise.all(
      ['a', 'b', 'c', 'd'].map((owner) => acquireJobLock('metrics', 60_000, { owner, now })),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
  });
});

const BUDGET_USD = 5;

describe('fleet-wide Jev cost cap (SCAL-1)', () => {
  it('opens the breaker when other instances have spent the budget', async () => {
    let fleetSpend = 0;
    const telemetry: Telemetry = {
      record: () => Promise.resolve(),
      monthSpendUsd: () => Promise.resolve(fleetSpend),
    };
    const layer = createDecisionLayer({
      config: CONFIGURED,
      logger,
      telemetry,
      breaker: createBreaker({ monthlyBudgetUsd: BUDGET_USD }),
      client: { ask: () => Promise.reject(new Error('not called')) },
    });
    await layer.init();
    expect(layer.breakerStatus()).toBe('closed');

    fleetSpend = BUDGET_USD; // spent by the other instances
    await layer.syncSpend();
    expect(layer.breakerStatus()).toBe('open');
  });
});

describe('metrics endpoint (OBS-1)', () => {
  const TOKEN = 'metrics-token-0123456789abcdef0123456789';

  it('is off unless METRICS_TOKEN is set', async () => {
    const ctx = buildTestApp();
    expect((await request(ctx.app).get('/metrics')).status).toBe(404);
  });

  it('requires the bearer token', async () => {
    const ctx = buildTestApp({ env: { METRICS_TOKEN: TOKEN } });
    expect((await request(ctx.app).get('/metrics')).status).toBe(401);
    expect(
      (await request(ctx.app).get('/metrics').set('authorization', 'Bearer wrong')).status,
    ).toBe(401);
  });

  it('reports requests by route pattern, never by raw id', async () => {
    const ctx = buildTestApp({ env: { METRICS_TOKEN: TOKEN } });
    const id = String(new Types.ObjectId());
    await request(ctx.app).get('/api/v1/healthz');
    await request(ctx.app).get(`/api/v1/transactions/${id}`);

    const res = await request(ctx.app).get('/metrics').set('authorization', `Bearer ${TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.text).toContain('kavo_http_requests_total{method="GET",route="/api/v1/healthz"');
    expect(res.text).toContain('kavo_http_request_duration_seconds_bucket');
    expect(res.text).toContain('nodejs_eventloop_lag_p99_seconds');
    expect(res.text).toContain('kavo_jev_breaker_open 0');
    expect(res.text).not.toContain(id);
  });
});

describe('email retries (CRIT-1 groundwork)', () => {
  const message = { to: 'a@example.com', subject: 's', text: 't' };

  it('retries a failing transport and succeeds without surfacing the failures', async () => {
    let calls = 0;
    let retries = 0;
    const flaky = {
      send: () => (++calls < 3 ? Promise.reject(new Error('busy')) : Promise.resolve()),
    };
    const mailer = withRetries(flaky, { logger, baseDelayMs: 1, onRetry: () => retries++ });
    await expect(mailer.send(message)).resolves.toBeUndefined();
    expect(calls).toBe(3);
    expect(retries).toBe(2);
  });

  it('gives up after the last attempt and counts the failure', async () => {
    let failures = 0;
    const down = { send: () => Promise.reject(new Error('down')) };
    const mailer = withRetries(down, { logger, baseDelayMs: 1, onFailure: () => failures++ });
    await expect(mailer.send(message)).rejects.toThrow('down');
    expect(failures).toBe(1);
  });
});
