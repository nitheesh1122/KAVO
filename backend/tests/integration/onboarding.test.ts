/**
 * Step B5 endpoints (DECISIONS.md A15–A17): privacy-notice acceptance gates
 * uploads, onboarding completion, and the confirm screen's batch rows.
 */
import { type BatchRowView, type MeResponse, PRIVACY_NOTICE } from '@kavo/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { manifest, sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;

async function me(ctx: Ctx, s: TestSession): Promise<MeResponse> {
  const res = await request(ctx.app).get('/api/v1/auth/me').set(s.headers);
  return (res.body as { data: MeResponse }).data;
}

function upload(ctx: Ctx, s: TestSession, file = 'b-2026-12.csv') {
  return request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', sample(file).buffer, { filename: file, contentType: 'text/csv' });
}

/** Imports a sample to `done`, confirming the manifest mapping when asked. */
async function importSample(ctx: Ctx, s: TestSession, file = 'b-2026-12.csv'): Promise<string> {
  const res = await upload(ctx, s, file);
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  const id = (res.body as { data: { batchId: string } }).data.batchId;
  await ctx.drain();
  const batch = await request(ctx.app).get(`/api/v1/uploads/${id}`).set(s.headers);
  if ((batch.body as { data: { status: string } }).data.status === 'needs_confirmation') {
    await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: sample(file).entry.mapping, dateFormat: 'DD/MM/YYYY' });
    await ctx.drain();
  }
  return id;
}

describe('PATCH /me/prefs', () => {
  it('requires a session and the CSRF token', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app, { acceptPrivacy: false });
    const body = { privacyNoticeVersion: PRIVACY_NOTICE.version };

    const anon = await request(ctx.app)
      .patch('/api/v1/me/prefs')
      .set({ 'X-CSRF-Token': s.csrf, Cookie: s.headers.Cookie ?? '' })
      .send(body);
    expect(anon.status).toBe(401);

    const noCsrf = await request(ctx.app)
      .patch('/api/v1/me/prefs')
      .set('Authorization', `Bearer ${s.accessToken}`)
      .send(body);
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe('CSRF_FAILED');
    expect((await me(ctx, s)).prefs.privacyNoticeVersion).toBeNull();
  });

  it('records acceptance of the current notice on the profile', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app, { acceptPrivacy: false });
    const res = await request(ctx.app)
      .patch('/api/v1/me/prefs')
      .set(s.headers)
      .send({ privacyNoticeVersion: PRIVACY_NOTICE.version });
    expect(res.status).toBe(204);
    expect((await me(ctx, s)).prefs).toEqual({
      hideAmounts: false,
      privacyNoticeVersion: PRIVACY_NOTICE.version,
    });
  });

  it('updates hideAmounts without touching the accepted notice', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await request(ctx.app)
      .patch('/api/v1/me/prefs')
      .set(s.headers)
      .send({ hideAmounts: true });
    expect(res.status).toBe(204);
    expect((await me(ctx, s)).prefs).toEqual({
      hideAmounts: true,
      privacyNoticeVersion: PRIVACY_NOTICE.version,
    });
  });

  it.each([
    ['an old notice version', { privacyNoticeVersion: PRIVACY_NOTICE.version - 1 }],
    ['a future notice version', { privacyNoticeVersion: PRIVACY_NOTICE.version + 1 }],
    ['an empty body', {}],
    ['an unknown field', { onboarding: { completedAt: '2026-01-01' } }],
    ['a non-boolean hideAmounts', { hideAmounts: 'yes' }],
  ])('rejects %s', async (_label, body) => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app, { acceptPrivacy: false });
    const res = await request(ctx.app).patch('/api/v1/me/prefs').set(s.headers).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    const profile = await me(ctx, s);
    expect(profile.prefs).toEqual({ hideAmounts: false, privacyNoticeVersion: null });
    expect(profile.onboarding.completedAt).toBeNull();
  });
});

describe('POST /uploads — privacy notice gate', () => {
  it('refuses uploads until the current notice is accepted', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app, { acceptPrivacy: false });

    const blocked = await upload(ctx, s);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('PRIVACY_NOTICE_REQUIRED');
    expect((await request(ctx.app).get('/api/v1/uploads').set(s.headers)).body.data).toEqual([]);

    await request(ctx.app)
      .patch('/api/v1/me/prefs')
      .set(s.headers)
      .send({ privacyNoticeVersion: PRIVACY_NOTICE.version });
    expect((await upload(ctx, s)).status).toBe(202);
    await ctx.drain();
  });

  it("does not accept the notice on another user's behalf", async () => {
    const ctx = buildTestApp();
    await signInNewUser(ctx.app);
    const other = await signInNewUser(ctx.app, { acceptPrivacy: false });
    expect((await upload(ctx, other)).status).toBe(403);
  });
});

describe('POST /me/onboarding/complete', () => {
  it('requires a finished upload', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const early = await request(ctx.app).post('/api/v1/me/onboarding/complete').set(s.headers);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('VALIDATION_FAILED');

    // A batch still waiting for its mapping does not count.
    expect((await upload(ctx, s)).status).toBe(202);
    await ctx.drain();
    const waiting = await request(ctx.app).post('/api/v1/me/onboarding/complete').set(s.headers);
    expect(waiting.status).toBe(409);
    expect((await me(ctx, s)).onboarding.completedAt).toBeNull();
  });

  it('completes once and keeps the first completion time', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);

    const first = await request(ctx.app).post('/api/v1/me/onboarding/complete').set(s.headers);
    expect(first.status).toBe(204);
    const completedAt = (await me(ctx, s)).onboarding.completedAt;
    expect(completedAt).not.toBeNull();

    const again = await request(ctx.app).post('/api/v1/me/onboarding/complete').set(s.headers);
    expect(again.status).toBe(204);
    expect((await me(ctx, s)).onboarding.completedAt).toBe(completedAt);
  });

  it("does not count another user's uploads", async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    await importSample(ctx, owner);
    const other = await signInNewUser(ctx.app);
    const res = await request(ctx.app).post('/api/v1/me/onboarding/complete').set(other.headers);
    expect(res.status).toBe(409);
  });

  it('requires a session and the CSRF token', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const anon = await request(ctx.app)
      .post('/api/v1/me/onboarding/complete')
      .set({ 'X-CSRF-Token': s.csrf, Cookie: s.headers.Cookie ?? '' });
    expect(anon.status).toBe(401);
    const noCsrf = await request(ctx.app)
      .post('/api/v1/me/onboarding/complete')
      .set('Authorization', `Bearer ${s.accessToken}`);
    expect(noCsrf.status).toBe(403);
  });
});

describe('GET /uploads/:id/rows', () => {
  it('lists undecided rows first, then the lowest confidence', async () => {
    const file = 'b-2026-12.csv';
    const jev = scriptedJev({
      mappings: new Map(
        manifest.map((m) => [sampleHeaders(m.file).join('|'), m.mapping as Record<string, string>]),
      ),
    });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    const id = await importSample(ctx, s, file);

    const res = await request(ctx.app).get(`/api/v1/uploads/${id}/rows?limit=50`).set(s.headers);
    expect(res.status).toBe(200);
    const rows = (res.body as { data: BatchRowView[] }).data;
    expect(rows).toHaveLength(sample(file).entry.validRows);

    const confidences = rows.map((r) => r.categoryConfidence ?? -1);
    expect(confidences).toEqual([...confidences].sort((a, b) => a - b));
    expect(new Set(confidences).size).toBeGreaterThan(1);
    for (const row of rows) {
      expect(Number.isSafeInteger(row.amountMinor)).toBe(true);
      expect(Object.keys(row).sort()).toEqual([
        'amountMinor',
        'category',
        'categoryConfidence',
        'categorySource',
        'date',
        'description',
        'id',
        'kind',
        'reviewStatus',
      ]);
    }
  });

  it('defaults to 10 rows and validates the limit', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const id = await importSample(ctx, s);

    const rows = await request(ctx.app).get(`/api/v1/uploads/${id}/rows`).set(s.headers);
    expect(rows.status).toBe(200);
    expect(rows.body.data).toHaveLength(10);
    // Without Jev every row is undecided: `Other`, from the import, pending review (A13).
    for (const row of rows.body.data as BatchRowView[]) {
      expect(row).toMatchObject({
        category: 'Other',
        categorySource: 'import',
        categoryConfidence: null,
        reviewStatus: 'pending',
      });
    }

    for (const limit of ['0', '51', 'abc']) {
      const bad = await request(ctx.app)
        .get(`/api/v1/uploads/${id}/rows?limit=${limit}`)
        .set(s.headers);
      expect(bad.status).toBe(400);
      expect(bad.body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it("returns 404 for another user's batch and for malformed ids", async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    const id = await importSample(ctx, owner);
    const other = await signInNewUser(ctx.app);

    const foreign = await request(ctx.app).get(`/api/v1/uploads/${id}/rows`).set(other.headers);
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('NOT_FOUND');
    const malformed = await request(ctx.app).get('/api/v1/uploads/nope/rows').set(owner.headers);
    expect(malformed.status).toBe(404);
    const anon = await request(ctx.app).get(`/api/v1/uploads/${id}/rows`);
    expect(anon.status).toBe(401);
  });
});
