/**
 * SEC-3 (DECISIONS.md A29): with SHARED_STATE=mongo, rate limits and login
 * backoff hold across API instances, because the counters live in MongoDB.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { resolveSharedState } from '../../src/config/env.js';
import { RateLimitCounter } from '../../src/models/SharedCounter.js';
import { MongoRateLimitStore } from '../../src/services/sharedState/rateLimitStore.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { testEnv } from '../helpers/env.js';

useTestDb();

const shared = { SHARED_STATE: 'mongo' };
const limits = {
  globalPerMinute: 1000,
  loginPerMinute: 1000,
  uploadsPerHour: 10,
  forgotPasswordPer15Min: 3,
};

describe('SHARED_STATE setting', () => {
  it('defaults to memory outside production and mongo in production', () => {
    expect(testEnv().SHARED_STATE).toBe('memory');
    expect(testEnv({ SHARED_STATE: 'mongo' }).SHARED_STATE).toBe('mongo');
    // A production env can't be loaded in tests (the console mailer is refused, CRIT-1),
    // so the default is checked through its resolver.
    expect(resolveSharedState('production', undefined)).toBe('mongo');
    expect(resolveSharedState('production', 'memory')).toBe('memory');
  });
});

describe('shared rate limits (SEC-3)', () => {
  it('counts requests to two instances against one limit', async () => {
    const a = buildTestApp({ env: shared, rateLimits: limits });
    const b = buildTestApp({ env: shared, rateLimits: limits });
    const send = (app: typeof a.app) =>
      request(app).post('/api/v1/auth/forgot-password').send({ email: 'a@example.com' });

    expect((await send(a.app)).status).toBe(202);
    expect((await send(b.app)).status).toBe(202);
    expect((await send(a.app)).status).toBe(202);
    const fourth = await send(b.app);
    expect(fourth.status).toBe(429);
    expect(fourth.body.error.code).toBe('RATE_LIMITED');
  });

  it('keeps separate limiters apart and stores no IP in clear', async () => {
    const a = buildTestApp({ env: shared, rateLimits: limits });
    await request(a.app).post('/api/v1/auth/forgot-password').send({ email: 'a@example.com' });
    const docs = await RateLimitCounter.find().lean();
    expect(docs.length).toBeGreaterThanOrEqual(2); // global + forgot-password
    expect(JSON.stringify(docs)).not.toMatch(/127\.0\.0\.1|::1|ffff/);
  });

  it('locks a guessed account on every instance (login backoff)', async () => {
    const a = buildTestApp({ env: shared });
    const b = buildTestApp({ env: shared });
    const login = (app: typeof a.app) =>
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@example.com', password: 'wrong-pass-1' });
    for (let i = 0; i < 6; i++) {
      expect((await login(i % 2 === 0 ? a.app : b.app)).status).toBe(401);
    }
    expect((await login(a.app)).status).toBe(429);
    expect((await login(b.app)).status).toBe(429);
  });
});

describe('MongoRateLimitStore', () => {
  it('restarts the window once it has passed and supports decrement and reset', async () => {
    const store = new MongoRateLimitStore('unit');
    store.windowMs = 50;
    expect((await store.increment('k')).totalHits).toBe(1);
    expect((await store.increment('k')).totalHits).toBe(2);
    await store.decrement('k');
    expect((await store.increment('k')).totalHits).toBe(2);

    await new Promise((r) => setTimeout(r, 80));
    expect((await store.increment('k')).totalHits).toBe(1);

    await store.resetKey('k');
    expect((await store.increment('k')).totalHits).toBe(1);
  });

  it('counts every hit when requests arrive at once', async () => {
    const store = new MongoRateLimitStore('burst');
    const results = await Promise.all(Array.from({ length: 20 }, () => store.increment('k')));
    expect(Math.max(...results.map((r) => r.totalHits))).toBe(20);
  });
});
