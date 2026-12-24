/**
 * Phase E failure drills (§10.4, §11 "drills pass with zero fallback rules"):
 * Jev down, cost breaker open, and a job that crashed mid-batch. In every case
 * nothing is guessed: rows wait in review, judgments wait for Jev, and the UI
 * is told.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/config/logger.js';
import { recoverStaleBatches } from '../../src/jobs/uploadQueue.js';
import { ReviewItem } from '../../src/models/ReviewItem.js';
import { Transaction } from '../../src/models/Transaction.js';
import { UploadBatch } from '../../src/models/UploadBatch.js';
import { createRetryService } from '../../src/services/retryPending.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { buildLayer, scriptedJev } from '../helpers/jev.js';
import { manifest, sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;
const FILE = 'b-2026-12.csv';
const ROWS = sample(FILE).entry.validRows;
const logger = createLogger('silent');
const mappings = () =>
  new Map(
    manifest.map((m) => [sampleHeaders(m.file).join('|'), m.mapping as Record<string, string>]),
  );

async function upload(ctx: Ctx, s: TestSession, file = FILE) {
  const res = await request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', sample(file).buffer, { filename: file, contentType: 'text/csv' });
  expect(res.status).toBe(202);
  await ctx.drain();
  const id = res.body.data.batchId as string;
  const batch = await request(ctx.app).get(`/api/v1/uploads/${id}`).set(s.headers);
  if (batch.body.data.status === 'needs_confirmation') {
    await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: sample(file).entry.mapping, dateFormat: 'DD/MM/YYYY' });
    await ctx.drain();
  }
  return id;
}

/** No row may carry a category Jev did not give it, and every undecided row is in review. */
async function expectNothingGuessed(userId: string) {
  const rows = await Transaction.find({ userId }).lean();
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    if (row.categorySource === 'import') {
      expect(row).toMatchObject({ category: 'Other', reviewStatus: 'pending', jevCategory: null });
    }
  }
}

describe('drill: Jev is down', () => {
  it('imports everything into review, marks the batch degraded, then recovers', async () => {
    const down = buildLayer(Array.from({ length: 100 }, () => 503));
    const ctx = buildTestApp({ decisionLayer: down.layer });
    const s = await signInNewUser(ctx.app);
    const id = await upload(ctx, s);

    const batch = await UploadBatch.findById(id).lean();
    expect(batch).toMatchObject({ status: 'done', decisionStats: { degraded: true } });
    expect(await Transaction.countDocuments({ userId: s.userId, categorySource: 'import' })).toBe(
      ROWS,
    );
    expect(await ReviewItem.countDocuments({ userId: s.userId, reason: 'JEV_UNAVAILABLE' })).toBe(
      ROWS,
    );
    await expectNothingGuessed(s.userId);

    // Jev is back: the retry job decides the rows; nothing was lost in between.
    const up = scriptedJev({ mappings: mappings() });
    const result = await createRetryService({ decisionLayer: up.layer, logger }).runOnce();
    expect(result).toMatchObject({ attempted: ROWS, decided: ROWS });
    expect(await Transaction.countDocuments({ userId: s.userId, categorySource: 'import' })).toBe(
      0,
    );
  });
});

describe('drill: cost breaker open', () => {
  it('stops calling Jev, queues every judgment for review and reports it', async () => {
    const jev = scriptedJev({ mappings: mappings(), monthlyBudgetUsd: 0.001 });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);

    await upload(ctx, s, 'a-2026-10.csv'); // spends past the cap
    expect(jev.layer.breakerStatus()).toBe('open');
    const health = await request(ctx.app).get('/api/v1/healthz');
    expect(health.body.data.jevBreaker).toBe('open');

    const sent = jev.requests.length;
    const id = await upload(ctx, s, FILE);
    expect(jev.requests.length).toBe(sent); // no further calls at all
    expect(await UploadBatch.findById(id).lean()).toMatchObject({
      status: 'done',
      decisionStats: { degraded: true },
    });
    expect(await Transaction.countDocuments({ batchId: id, categorySource: 'import' })).toBe(ROWS);
    await expectNothingGuessed(s.userId);

    const retry = await createRetryService({ decisionLayer: jev.layer, logger }).runOnce();
    expect(retry.skipped).toBe('breaker_open');

    await request(ctx.app)
      .post('/api/v1/budgets')
      .set(s.headers)
      .send({ category: 'Other', limitMinor: 100000 });
    const budgets = await request(ctx.app).get('/api/v1/budgets/status').set(s.headers);
    expect(budgets.body.data.degraded).toBe(true);
    expect(budgets.body.data.budgets[0].severity).toBeNull();
    expect(jev.requests.length).toBe(sent);
  });
});

describe('drill: job crashed mid-batch', () => {
  it('requeues a batch left processing and finishes it exactly once', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const id = await upload(ctx, s);
    expect(await Transaction.countDocuments({ batchId: id })).toBe(ROWS);

    // Simulate a crash after the rows were written but before the batch was closed.
    // The crashed worker's heartbeat stopped long ago (SCAL-1).
    await UploadBatch.updateOne(
      { _id: id },
      { $set: { status: 'processing', startedAt: new Date(0), heartbeatAt: new Date(0) } },
    );
    const requeued = await recoverStaleBatches(ctx.enqueue);
    expect(requeued).toBeGreaterThanOrEqual(1);
    await ctx.drain();

    const batch = await UploadBatch.findById(id).lean();
    expect(batch?.status).not.toBe('processing');
    // Idempotent: the unique dedupe hash means no row was inserted twice.
    expect(await Transaction.countDocuments({ userId: s.userId })).toBe(ROWS);
  });
});

describe('near-duplicates (D7)', () => {
  const statement = (rows: string[]) =>
    Buffer.from(['Date,Description,Amount', ...rows].join('\n'), 'utf8');

  async function uploadText(ctx: Ctx, s: TestSession, name: string, rows: string[]) {
    const res = await request(ctx.app)
      .post('/api/v1/uploads')
      .set(s.headers)
      .attach('file', statement(rows), { filename: name, contentType: 'text/csv' });
    expect(res.status).toBe(202);
    await ctx.drain();
    return res.body.data.batchId as string;
  }

  it('asks Jev about same-amount rows from another upload and opens review items', async () => {
    const jev = scriptedJev({ mappings: mappings() });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    await uploadText(ctx, s, 'one.csv', [
      '01/12/2026,NEFT/111/LANDLORD/RENT,-25000.00',
      '05/12/2026,UPI/CORNER STORE/Groceries,-450.00',
    ]);
    const second = await uploadText(ctx, s, 'two.csv', [
      '02/12/2026,NEFT/999/LANDLORD/RENT,-25000.00', // same payment, different reference
      '06/12/2026,UPI/BOOK SHOP/Books,-450.00', // same amount, different payment
    ]);

    const items = await ReviewItem.find({ userId: s.userId, type: 'duplicate' }).lean();
    expect(items).toHaveLength(1);
    const flagged = await Transaction.findById(items[0]?.transactionId).lean();
    expect(flagged?.description).toBe('NEFT/999/LANDLORD/RENT');
    expect(flagged?.batchId.toString()).toBe(second);

    // The state sent for D7 holds descriptions and day gaps only.
    const dupRequest = jev.requests.find((r) => 'duplicateChecks' in (r.body.state as object));
    const wire = JSON.stringify(dupRequest?.body.state);
    expect(wire).toContain('1 day apart');
    expect(wire).not.toMatch(/25000|25,000|450/);

    // The transactions API shows the question; "delete" removes the repeated row.
    const list = await request(ctx.app).get('/api/v1/transactions?review=pending').set(s.headers);
    const row = list.body.data.find(
      (t: { description: string }) => t.description === 'NEFT/999/LANDLORD/RENT',
    );
    expect(row.duplicateOf).toMatchObject({ description: 'NEFT/111/LANDLORD/RENT' });
    const del = await request(ctx.app)
      .post(`/api/v1/review/${row.duplicateOf.reviewId}/resolve`)
      .set(s.headers)
      .send({ value: 'delete' });
    expect(del.status).toBe(204);
    expect(await Transaction.findById(row.id)).toBeNull();
  });

  it('owes the check when Jev is down, and the retry job runs it later', async () => {
    const ctx = buildTestApp(); // unconfigured
    const s = await signInNewUser(ctx.app);
    await uploadText(ctx, s, 'one.csv', ['01/12/2026,NEFT/111/LANDLORD/RENT,-25000.00']);
    const second = await uploadText(ctx, s, 'two.csv', [
      '02/12/2026,NEFT/999/LANDLORD/RENT,-25000.00',
    ]);
    expect((await UploadBatch.findById(second).lean())?.duplicateCheckPending).toBe(true);
    expect(await ReviewItem.countDocuments({ type: 'duplicate' })).toBe(0);

    const up = scriptedJev({ mappings: mappings() });
    await createRetryService({ decisionLayer: up.layer, logger }).runOnce();
    expect((await UploadBatch.findById(second).lean())?.duplicateCheckPending).toBe(false);
    expect(await ReviewItem.countDocuments({ type: 'duplicate', status: 'pending' })).toBe(1);
  });
});

describe('drill: crash between upload writes (UPL-1)', () => {
  it('a re-run counts its own rows as imported and restores missing review items', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const id = await upload(ctx, s);
    const pending = await Transaction.countDocuments({ batchId: id, reviewStatus: 'pending' });
    expect(pending).toBe(ROWS); // Jev unavailable: every row waits in review

    // Simulate a crash after the rows were inserted but before their review
    // items and the batch were written.
    await ReviewItem.deleteMany({ batchId: id });
    await UploadBatch.updateOne(
      { _id: id },
      {
        $set: {
          status: 'processing',
          startedAt: new Date(0),
          heartbeatAt: new Date(0),
          counts: { total: 0, imported: 0, duplicates: 0, failed: 0 },
        },
      },
    );
    // Staging is gone once a batch finishes; restore it as it was mid-run.
    const { UploadStaging } = await import('../../src/models/UploadStaging.js');
    const { parseStatement } = await import('../../src/services/ingest/parseCsv.js');
    const parsed = parseStatement(sample(FILE).buffer.toString('utf8'));
    if (!parsed.ok) throw new Error('sample did not parse');
    await UploadStaging.create({
      batchId: id,
      userId: s.userId,
      chunk: 0,
      headers: parsed.headers,
      rows: parsed.rows,
    });

    await recoverStaleBatches(ctx.enqueue);
    await ctx.drain();

    const batch = await UploadBatch.findById(id).lean();
    expect(batch?.status).toBe('done');
    expect(batch?.counts).toMatchObject({ imported: ROWS, duplicates: 0 });
    expect(await Transaction.countDocuments({ userId: s.userId })).toBe(ROWS);
    expect(
      await ReviewItem.countDocuments({ batchId: id, type: 'category', status: 'pending' }),
    ).toBe(ROWS);
    expect(batch?.decisionStats?.reviewCount).toBe(ROWS);
  });

  it('an unexpected failure after inserting rolls the batch back instead of half-importing', async () => {
    const { vi } = await import('vitest');
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const spy = vi
      .spyOn(ReviewItem, 'insertMany')
      .mockRejectedValueOnce(new Error('connection reset'));
    try {
      const res = await request(ctx.app)
        .post('/api/v1/uploads')
        .set(s.headers)
        .attach('file', sample(FILE).buffer, { filename: FILE, contentType: 'text/csv' });
      const id = res.body.data.batchId as string;
      await ctx.drain();
      const status = (await UploadBatch.findById(id).lean())?.status;
      if (status === 'needs_confirmation') {
        await request(ctx.app)
          .post(`/api/v1/uploads/${id}/mapping`)
          .set(s.headers)
          .send({ mapping: sample(FILE).entry.mapping, dateFormat: 'DD/MM/YYYY' });
        await ctx.drain();
      }
      const batch = await UploadBatch.findById(id).lean();
      expect(batch).toMatchObject({ status: 'failed', failureCode: 'PROCESSING_ERROR' });
      expect(await Transaction.countDocuments({ userId: s.userId })).toBe(0);
      expect(await ReviewItem.countDocuments({ batchId: id })).toBe(0);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('drill: account deleted while its upload is processing (ACC-1)', () => {
  it('leaves no transactions behind for the deleted account', async () => {
    const { User } = await import('../../src/models/User.js');
    const base = buildLayer([]).layer;
    let userToDelete = '';
    const layer = {
      ...base,
      // The account is deleted while categorisation is in flight.
      categorizeRows: async (...args: Parameters<typeof base.categorizeRows>) => {
        await User.deleteOne({ _id: userToDelete });
        await UploadBatch.deleteMany({ userId: userToDelete });
        return base.categorizeRows(...args);
      },
    } as typeof base;
    const ctx = buildTestApp({ decisionLayer: layer });
    const s = await signInNewUser(ctx.app);
    userToDelete = s.userId;
    const res = await request(ctx.app)
      .post('/api/v1/uploads')
      .set(s.headers)
      .attach('file', sample(FILE).buffer, { filename: FILE, contentType: 'text/csv' });
    expect(res.status).toBe(202);
    await ctx.drain();
    // The batch may have paused for its mapping before categorisation; confirm via the service.
    const id = res.body.data.batchId as string;
    if (await UploadBatch.exists({ _id: id, status: 'needs_confirmation' })) {
      await ctx.uploads.confirmMapping(s.userId, id, {
        mapping: sample(FILE).entry.mapping,
        dateFormat: 'DD/MM/YYYY',
      });
      await ctx.drain();
    }
    expect(await Transaction.countDocuments({ userId: s.userId })).toBe(0);
    expect(await ReviewItem.countDocuments({ userId: s.userId })).toBe(0);
  });
});
