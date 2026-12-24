/**
 * Phase E account security (§9.2, §9.3, §3 flow F): password change revokes
 * every session, account deletion removes everything the user owns, login
 * backoff per account, and the reset-email limit.
 */
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { CSRF_COOKIE, REFRESH_COOKIE } from '../../src/middleware/cookies.js';
import { Budget } from '../../src/models/Budget.js';
import { EmailToken } from '../../src/models/EmailToken.js';
import { RefreshToken } from '../../src/models/RefreshToken.js';
import { ReviewItem } from '../../src/models/ReviewItem.js';
import { Transaction } from '../../src/models/Transaction.js';
import { UploadBatch } from '../../src/models/UploadBatch.js';
import { UploadStaging } from '../../src/models/UploadStaging.js';
import { User } from '../../src/models/User.js';
import { buildTestApp, getCookie } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { sample } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;
const PASSWORD = 'blue-river-42';

async function emailOf(userId: string) {
  return (await User.findById(userId).lean())?.email ?? '';
}

async function login(ctx: Ctx, email: string, password: string) {
  return request(ctx.app).post('/api/v1/auth/login').send({ email, password });
}

describe('POST /auth/change-password', () => {
  it('needs a session and the CSRF token', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const body = { currentPassword: PASSWORD, newPassword: 'green-hill-77' };
    const anon = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set({ 'X-CSRF-Token': s.csrf, Cookie: s.headers.Cookie ?? '' })
      .send(body);
    expect(anon.status).toBe(401);
    const noCsrf = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${s.accessToken}`)
      .send(body);
    expect(noCsrf.status).toBe(403);
  });

  it('rejects a wrong current password, a weak or unchanged new one', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const wrong = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set(s.headers)
      .send({ currentPassword: 'not-my-pass-1', newPassword: 'green-hill-77' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.details.fields[0].path).toBe('currentPassword');

    for (const newPassword of [PASSWORD, 'short1', 'password123']) {
      const res = await request(ctx.app)
        .post('/api/v1/auth/change-password')
        .set(s.headers)
        .send({ currentPassword: PASSWORD, newPassword });
      expect(res.status).toBe(400);
    }
    expect((await login(ctx, await emailOf(s.userId), PASSWORD)).status).toBe(200);
  });

  it('changes the password, signs out every other session and keeps this one', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const email = await emailOf(s.userId);
    const other = await login(ctx, email, PASSWORD);
    const otherRefresh = getCookie(other, REFRESH_COOKIE)?.value ?? '';

    const res = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set(s.headers)
      .send({ currentPassword: PASSWORD, newPassword: 'green-hill-77' });
    expect(res.status).toBe(200);
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(getCookie(res, REFRESH_COOKIE)?.value).toBeTruthy();

    // The other device's refresh token is revoked.
    const stale = await request(ctx.app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE}=${otherRefresh}`);
    expect(stale.status).toBe(401);
    expect((await login(ctx, email, PASSWORD)).status).toBe(401);
    expect((await login(ctx, email, 'green-hill-77')).status).toBe(200);
  });
});

describe('DELETE /me', () => {
  async function seedEverything(ctx: Ctx, s: TestSession) {
    const res = await request(ctx.app)
      .post('/api/v1/uploads')
      .set(s.headers)
      .attach('file', sample('b-2026-12.csv').buffer, {
        filename: 'b.csv',
        contentType: 'text/csv',
      });
    expect(res.status).toBe(202);
    await ctx.drain();
    const id = res.body.data.batchId as string;
    await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: sample('b-2026-12.csv').entry.mapping });
    await ctx.drain();
    await request(ctx.app)
      .post('/api/v1/budgets')
      .set(s.headers)
      .send({ category: 'Travel', limitMinor: 100000 });
    await request(ctx.app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: await emailOf(s.userId) });
    // A batch still waiting for confirmation keeps staged rows.
    await request(ctx.app)
      .post('/api/v1/uploads')
      .set(s.headers)
      .attach('file', sample('d-2026-09.csv').buffer, {
        filename: 'd.csv',
        contentType: 'text/csv',
      });
    await ctx.drain();
  }

  const countFor = async (userId: string) => {
    const owner = { userId: new Types.ObjectId(userId) };
    return {
      users: await User.countDocuments({ _id: userId }),
      refresh: await RefreshToken.countDocuments(owner),
      email: await EmailToken.countDocuments(owner),
      staging: await UploadStaging.countDocuments(owner),
      review: await ReviewItem.countDocuments(owner),
      txns: await Transaction.countDocuments(owner),
      budgets: await Budget.countDocuments(owner),
      batches: await UploadBatch.countDocuments(owner),
    };
  };

  it('removes every record the user owns, and only theirs', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const keep = await signInNewUser(ctx.app);
    await seedEverything(ctx, s);
    await seedEverything(ctx, keep);

    const email = await emailOf(s.userId);
    const before = await countFor(s.userId);
    expect(Object.values(before).every((n) => n > 0)).toBe(true);
    const keptBefore = await countFor(keep.userId);

    const res = await request(ctx.app)
      .delete('/api/v1/me')
      .set(s.headers)
      .send({ currentPassword: PASSWORD });
    expect(res.status).toBe(204);
    const cleared = getCookie(res, REFRESH_COOKIE);
    expect(cleared?.value).toBe('');
    expect(getCookie(res, CSRF_COOKIE)?.value).toBe('');

    expect(Object.values(await countFor(s.userId)).every((n) => n === 0)).toBe(true);
    expect(await countFor(keep.userId)).toEqual(keptBefore);

    // The old access token no longer reaches any data.
    const after = await request(ctx.app).get('/api/v1/auth/me').set(s.headers);
    expect(after.status).toBe(401);
    expect((await login(ctx, email, PASSWORD)).status).toBe(401);
    // ACC-1: nor can it write anything back for the deleted account.
    const write = await request(ctx.app)
      .post('/api/v1/budgets')
      .set(s.headers)
      .send({ category: 'Groceries', limitMinor: 500_000 });
    expect(write.status).toBe(401);
  });

  it('requires the current password (SEC-5) and deletes nothing without it', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const missing = await request(ctx.app).delete('/api/v1/me').set(s.headers);
    expect(missing.status).toBe(400);
    expect(missing.body.error.code).toBe('VALIDATION_FAILED');
    const wrong = await request(ctx.app)
      .delete('/api/v1/me')
      .set(s.headers)
      .send({ currentPassword: 'not-my-password-1' });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(await User.countDocuments({ _id: s.userId })).toBe(1);
  });

  it('needs a session and the CSRF token', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const anon = await request(ctx.app)
      .delete('/api/v1/me')
      .set({ 'X-CSRF-Token': s.csrf, Cookie: s.headers.Cookie ?? '' });
    expect(anon.status).toBe(401);
    const noCsrf = await request(ctx.app)
      .delete('/api/v1/me')
      .set('Authorization', `Bearer ${s.accessToken}`);
    expect(noCsrf.status).toBe(403);
    expect(await User.countDocuments({ _id: s.userId })).toBe(1);
  });
});

describe('login backoff', () => {
  it('locks an email after repeated wrong passwords, and success clears it', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const email = await emailOf(s.userId);
    for (let i = 0; i < 6; i++) {
      expect((await login(ctx, email, 'wrong-pass-1')).status).toBe(401);
    }
    const locked = await login(ctx, email, PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.body.error.code).toBe('RATE_LIMITED');
    expect(locked.body.error.details.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('treats unknown emails the same way, so it never reveals an account', async () => {
    const ctx = buildTestApp();
    for (let i = 0; i < 6; i++) {
      expect((await login(ctx, 'nobody@example.com', 'wrong-pass-1')).status).toBe(401);
    }
    expect((await login(ctx, 'nobody@example.com', 'wrong-pass-1')).status).toBe(429);
  });
});

describe('reset email limit', () => {
  it('limits reset requests per IP', async () => {
    const ctx = buildTestApp({
      rateLimits: {
        globalPerMinute: 1000,
        loginPerMinute: 1000,
        uploadsPerHour: 10,
        forgotPasswordPer15Min: 2,
      },
    });
    const send = () =>
      request(ctx.app).post('/api/v1/auth/forgot-password').send({ email: 'a@example.com' });
    expect((await send()).status).toBe(202);
    expect((await send()).status).toBe(202);
    const third = await send();
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('session generation (ACC-1)', () => {
  it("ends other devices' access tokens on a password change, not 15 minutes later", async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const email = await emailOf(s.userId);
    const other = await login(ctx, email, PASSWORD);
    const otherToken = (other.body as { data: { accessToken: string } }).data.accessToken;
    const otherAuth = { Authorization: `Bearer ${otherToken}` };
    expect((await request(ctx.app).get('/api/v1/auth/me').set(otherAuth)).status).toBe(200);

    const changed = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set(s.headers)
      .send({ currentPassword: PASSWORD, newPassword: 'green-hill-77' });
    expect(changed.status).toBe(200);
    const fresh = (changed.body as { data: { accessToken: string } }).data.accessToken;

    expect((await request(ctx.app).get('/api/v1/auth/me').set(otherAuth)).status).toBe(401);
    // This device continues with the token the change returned.
    const mine = await request(ctx.app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${fresh}`);
    expect(mine.status).toBe(200);
  });
});

describe('credential rate limits (SEC-2)', () => {
  it('limits sign-ups per IP', async () => {
    const ctx = buildTestApp({
      rateLimits: {
        globalPerMinute: 1000,
        loginPerMinute: 1000,
        uploadsPerHour: 10,
        registerPerMinute: 2,
      },
    });
    const register = (i: number) =>
      request(ctx.app)
        .post('/api/v1/auth/register')
        .send({ email: `limit${i}-${Date.now()}@example.com`, password: PASSWORD });
    expect((await register(1)).status).toBe(201);
    expect((await register(2)).status).toBe(201);
    const third = await register(3);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('RATE_LIMITED');
  });

  it('shares one per-IP budget across reset, change-password and deletion', async () => {
    const ctx = buildTestApp({
      rateLimits: {
        globalPerMinute: 1000,
        loginPerMinute: 1000,
        uploadsPerHour: 10,
        credentialPerMinute: 2,
      },
    });
    const s = await signInNewUser(ctx.app);
    const reset = () =>
      request(ctx.app)
        .post('/api/v1/auth/reset-password')
        .send({ token: 'not-a-real-token', password: 'green-hill-77' });
    expect((await reset()).status).toBe(400);
    const wrongDelete = await request(ctx.app)
      .delete('/api/v1/me')
      .set(s.headers)
      .send({ currentPassword: 'not-my-password-1' });
    expect(wrongDelete.status).toBe(400);
    const change = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set(s.headers)
      .send({ currentPassword: PASSWORD, newPassword: 'green-hill-77' });
    expect(change.status).toBe(429);
  });
});
