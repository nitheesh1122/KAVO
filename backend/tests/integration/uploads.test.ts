import type { UploadBatchView } from '@kavo/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { ReviewItem } from '../../src/models/ReviewItem.js';
import { Transaction } from '../../src/models/Transaction.js';
import { UploadStaging } from '../../src/models/UploadStaging.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;

async function upload(ctx: Ctx, s: TestSession, file: string, contents?: Buffer) {
  return request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', contents ?? sample(file).buffer, { filename: file, contentType: 'text/csv' });
}

async function getBatch(ctx: Ctx, s: TestSession, id: string): Promise<UploadBatchView> {
  const res = await request(ctx.app).get(`/api/v1/uploads/${id}`).set(s.headers);
  expect(res.status).toBe(200);
  return (res.body as { data: UploadBatchView }).data;
}

/** Uploads, drains the queue, and confirms the manifest mapping if the batch asks. */
async function importSample(
  ctx: Ctx,
  s: TestSession,
  file: string,
  dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY',
) {
  const res = await upload(ctx, s, file);
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  const id = (res.body as { data: { batchId: string } }).data.batchId;
  await ctx.drain();
  let batch = await getBatch(ctx, s, id);
  if (batch.status === 'needs_confirmation') {
    const confirm = await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: sample(file).entry.mapping, ...(dateFormat ? { dateFormat } : {}) });
    expect(confirm.status, JSON.stringify(confirm.body)).toBe(202);
    await ctx.drain();
    batch = await getBatch(ctx, s, id);
  }
  return batch;
}

describe('POST /uploads — request checks', () => {
  it('requires authentication and the CSRF token', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const anon = await request(ctx.app)
      .post('/api/v1/uploads')
      .set({ 'X-CSRF-Token': s.csrf, Cookie: s.headers.Cookie ?? '' })
      .attach('file', Buffer.from('a,b\n1,2\n'), 'x.csv');
    expect(anon.status).toBe(401);

    const noCsrf = await request(ctx.app)
      .post('/api/v1/uploads')
      .set({ Authorization: s.headers.Authorization ?? '' })
      .attach('file', Buffer.from('a,b\n1,2\n'), 'x.csv');
    expect(noCsrf.status).toBe(403);
  });

  it('rejects non-CSV, oversized, binary and empty files with specific codes', async () => {
    const ctx = buildTestApp({ env: { UPLOAD_MAX_MB: '1' } });
    const s = await signInNewUser(ctx.app);

    const txt = await upload(ctx, s, 'statement.txt', Buffer.from('a,b\n1,2\n'));
    expect(txt.status).toBe(400);
    expect(txt.body.error.code).toBe('UPLOAD_INVALID_TYPE');

    const big = await upload(ctx, s, 'big.csv', Buffer.alloc(1024 * 1024 + 10, 'a'));
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('UPLOAD_TOO_LARGE');

    const pdf = await upload(ctx, s, 'fake.csv', Buffer.from('%PDF-1.7 not a csv'));
    expect(pdf.status).toBe(400);
    expect(pdf.body.error).toMatchObject({
      code: 'UPLOAD_PARSE_FAILED',
      details: { reason: 'NOT_TEXT' },
    });

    const headerOnly = await upload(ctx, s, 'empty.csv', Buffer.from('Date,Amount\n'));
    expect(headerOnly.body.error).toMatchObject({ details: { reason: 'NO_DATA_ROWS' } });
  });

  it('limits uploads per user per hour', async () => {
    const ctx = buildTestApp({
      rateLimits: { globalPerMinute: 1000, loginPerMinute: 1000, uploadsPerHour: 2 },
    });
    const s = await signInNewUser(ctx.app);
    const statuses = [];
    for (let i = 0; i < 3; i++) statuses.push((await upload(ctx, s, 'a-2026-10.csv')).status);
    expect(statuses).toEqual([202, 202, 429]);
    await ctx.drain();
  });
});

describe('pipeline without a TypeSafe key (every decision unavailable)', () => {
  it('pauses for mapping, then imports every row as Other + pending review, flagged degraded', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await upload(ctx, s, 'a-2026-10.csv');
    expect(res.status).toBe(202);
    const id = res.body.data.batchId as string;
    await ctx.drain();

    const paused = await getBatch(ctx, s, id);
    expect(paused).toMatchObject({
      status: 'needs_confirmation',
      confirmationReasons: ['MAPPING_UNAVAILABLE'],
    });
    expect(paused.headers).toContain('Narration');
    expect(paused.preview).toHaveLength(5);

    const confirm = await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: sample('a-2026-10.csv').entry.mapping });
    expect(confirm.status).toBe(202);
    await ctx.drain();

    const done = await getBatch(ctx, s, id);
    expect(done.status).toBe('done');
    expect(done.counts).toMatchObject({ total: 42, imported: 42, failed: 0 });
    expect(done.decisionStats).toMatchObject({ degraded: true, reviewCount: 42, calls: 0 });
    expect(done.preview).toBeUndefined();

    const txns = await Transaction.find({ batchId: id }).lean();
    expect(txns).toHaveLength(42);
    expect(new Set(txns.map((t) => t.category))).toEqual(new Set(['Other']));
    expect(txns.every((t) => t.categorySource === 'import' && t.reviewStatus === 'pending')).toBe(
      true,
    );
    const totals = sample('a-2026-10.csv').entry.totals;
    expect(txns.filter((t) => t.amountMinor > 0).reduce((a, t) => a + t.amountMinor, 0)).toBe(
      totals.creditMinor,
    );
    expect(await ReviewItem.countDocuments({ batchId: id, reason: 'JEV_UNAVAILABLE' })).toBe(42);
    expect(await UploadStaging.countDocuments({ batchId: id })).toBe(0);
  });
});

describe('pipeline behaviour on the sample corpus', () => {
  it('skips exactly the 10 overlapping rows on re-upload', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const first = await importSample(ctx, s, 'a-2026-10.csv');
    const second = await importSample(ctx, s, 'a-2026-10-11-overlap.csv');
    expect(first.counts.imported).toBe(42);
    expect(second.counts).toMatchObject({ total: 40, imported: 30, duplicates: 10 });
    expect(await Transaction.countDocuments({})).toBe(72);
  });

  it('keeps each user’s duplicates separate', async () => {
    const ctx = buildTestApp();
    const a = await signInNewUser(ctx.app);
    const b = await signInNewUser(ctx.app);
    await importSample(ctx, a, 'a-2026-10.csv');
    const forB = await importSample(ctx, b, 'a-2026-10.csv');
    expect(forB.counts.imported).toBe(42);
  });

  it('asks for the date order when the file cannot prove it', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await upload(ctx, s, 'e-ambiguous-dates.csv');
    const id = res.body.data.batchId as string;
    await ctx.drain();

    const mapping = sample('e-ambiguous-dates.csv').entry.mapping;
    await request(ctx.app).post(`/api/v1/uploads/${id}/mapping`).set(s.headers).send({ mapping });
    await ctx.drain();
    const paused = await getBatch(ctx, s, id);
    expect(paused).toMatchObject({
      status: 'needs_confirmation',
      confirmationReasons: ['DATE_AMBIGUOUS'],
    });

    const missing = await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping });
    expect(missing.status).toBe(400);

    await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping, dateFormat: 'DD/MM/YYYY' });
    await ctx.drain();
    const done = await getBatch(ctx, s, id);
    expect(done).toMatchObject({ status: 'done', dateFormat: 'DD/MM/YYYY' });
    expect(done.counts.imported).toBe(20);
  });

  it('reports malformed rows with reasons and imports the rest', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const batch = await importSample(ctx, s, 'f-malformed-rows.csv');
    expect(batch.status).toBe('done');
    expect(batch.counts).toMatchObject({ total: 23, imported: 18, failed: 5 });
    expect(batch.rowErrors.map((e) => e.code)).toEqual(
      sample('f-malformed-rows.csv').entry.invalidRows,
    );
  });

  it.each(['b-2026-11.csv', 'c-2026-11.csv', 'd-2026-09.csv'])(
    'imports %s (BOM / UTF-16 / Windows-1252) to the paise',
    async (file) => {
      const ctx = buildTestApp();
      const s = await signInNewUser(ctx.app);
      const batch = await importSample(ctx, s, file);
      const { entry } = sample(file);
      expect(batch.counts.imported).toBe(entry.validRows);
      const txns = await Transaction.find({ batchId: batch.id }).lean();
      const debit = txns.filter((t) => t.amountMinor < 0).reduce((a, t) => a + t.amountMinor, 0);
      expect(debit).toBe(entry.totals.debitMinor);
    },
  );

  it('rejects a mapping that names columns the file does not have', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await upload(ctx, s, 'a-2026-10.csv');
    const id = res.body.data.batchId as string;
    await ctx.drain();
    const bad = await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: { date: 'Nope', description: 'Narration', amount: 'Closing Balance' } });
    expect(bad.status).toBe(400);
  });
});

describe('ownership (§9.2)', () => {
  it('hides other users’ batches behind 404 and lists only your own', async () => {
    const ctx = buildTestApp();
    const a = await signInNewUser(ctx.app);
    const b = await signInNewUser(ctx.app);
    const res = await upload(ctx, a, 'a-2026-10.csv');
    const id = res.body.data.batchId as string;
    await ctx.drain();

    expect((await request(ctx.app).get(`/api/v1/uploads/${id}`).set(b.headers)).status).toBe(404);
    const steal = await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(b.headers)
      .send({ mapping: sample('a-2026-10.csv').entry.mapping });
    expect(steal.status).toBe(404);
    expect((await request(ctx.app).get('/api/v1/uploads/not-an-id').set(a.headers)).status).toBe(
      404,
    );

    const listA = await request(ctx.app).get('/api/v1/uploads').set(a.headers);
    const listB = await request(ctx.app).get('/api/v1/uploads').set(b.headers);
    expect(listA.body.data).toHaveLength(1);
    expect(listB.body.data).toHaveLength(0);
  });
});

describe('pipeline with Jev answering (scripted)', () => {
  const mappings = new Map(
    ['a-2026-10.csv', 'b-2026-11.csv', 'c-2026-11.csv', 'd-2026-09.csv'].map((file) => [
      sampleHeaders(file).join('|'),
      sample(file).entry.mapping as Record<string, string>,
    ]),
  );

  it('maps automatically, applies the confidence bands and caches the layout', async () => {
    const jev = scriptedJev({ mappings });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);

    const res = await upload(ctx, s, 'b-2026-11.csv');
    const id = res.body.data.batchId as string;
    await ctx.drain();
    const batch = await getBatch(ctx, s, id);
    expect(batch.status).toBe('done');
    expect(batch.columnMapping).toEqual(sample('b-2026-11.csv').entry.mapping);
    expect(batch.decisionStats.degraded).toBe(false);

    const txns = await Transaction.find({ batchId: id }).sort({ date: 1, _id: 1 }).lean();
    expect(txns).toHaveLength(38);
    // Bands: 0.95 → assigned; 0.7 → assigned + review; 0.4 → Other + review.
    const byConfidence = (c: number) => txns.filter((t) => t.categoryConfidence === c);
    expect(
      byConfidence(0.95).every((t) => t.category === 'Food & Dining' && t.reviewStatus === 'none'),
    ).toBe(true);
    expect(
      byConfidence(0.7).every((t) => t.category === 'Shopping' && t.reviewStatus === 'pending'),
    ).toBe(true);
    expect(
      byConfidence(0.4).every((t) => t.category === 'Other' && t.reviewStatus === 'pending'),
    ).toBe(true);
    expect(txns.every((t) => t.categorySource === 'jev')).toBe(true);
    expect(batch.decisionStats.reviewCount).toBe(
      byConfidence(0.7).length + byConfidence(0.4).length,
    );
    // D4 may override the structural kind only at ≥0.9: self transfers become `transfer`.
    expect(
      txns.filter((t) => t.kind === 'transfer').every((t) => /SELF TRANSFER/.test(t.description)),
    ).toBe(true);

    // Same layout again: D1 comes from the cache, so only row decisions are asked.
    const mapCallsBefore = jev.requests.filter(
      (r) => 'map_date' in (r.body.questions as object),
    ).length;
    await importSample(ctx, s, 'b-2026-12.csv');
    const mapCallsAfter = jev.requests.filter(
      (r) => 'map_date' in (r.body.questions as object),
    ).length;
    expect(mapCallsBefore).toBe(1);
    expect(mapCallsAfter).toBe(1);
  });

  it('pauses for confirmation when D1 is unsure', async () => {
    const jev = scriptedJev({ mappings, mappingConfidence: 0.5 });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    const res = await upload(ctx, s, 'a-2026-10.csv');
    await ctx.drain();
    const batch = await getBatch(ctx, s, res.body.data.batchId as string);
    expect(batch).toMatchObject({
      status: 'needs_confirmation',
      confirmationReasons: ['MAPPING_UNCERTAIN'],
    });
    expect(batch.columnMapping).toEqual(sample('a-2026-10.csv').entry.mapping);
  });
});
