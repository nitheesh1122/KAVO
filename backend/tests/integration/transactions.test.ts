/**
 * Phase C transactions and review API (§6): filters, cursor paging, user
 * edits that win permanently, delete, apply-to-similar through Jev only, and
 * the review queue — every route scoped to the signed-in user.
 */
import type { ReviewItemView, TransactionView } from '@kavo/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { ReviewItem } from '../../src/models/ReviewItem.js';
import { Transaction } from '../../src/models/Transaction.js';
import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { manifest, sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;
const FILE = 'b-2026-12.csv';
const ROWS = sample(FILE).entry.validRows;

function scripted() {
  return scriptedJev({
    mappings: new Map(
      manifest.map((m) => [sampleHeaders(m.file).join('|'), m.mapping as Record<string, string>]),
    ),
  });
}

async function importSample(ctx: Ctx, s: TestSession, file = FILE) {
  const res = await request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', sample(file).buffer, { filename: file, contentType: 'text/csv' });
  expect(res.status).toBe(202);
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

const list = async (ctx: Ctx, s: TestSession, query = '') => {
  const res = await request(ctx.app).get(`/api/v1/transactions${query}`).set(s.headers);
  return {
    status: res.status,
    body: res.body as {
      data: TransactionView[];
      meta: { nextCursor: string | null; pendingReview: number };
    },
  };
};

describe('GET /transactions', () => {
  it('lists only the signed-in user’s rows, newest first, with the review count', async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    await importSample(ctx, owner);
    const other = await signInNewUser(ctx.app);

    const res = await list(ctx, owner, '?limit=100');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(ROWS);
    const dates = res.body.data.map((t) => t.date);
    expect(dates).toEqual([...dates].sort().reverse());
    // Unconfigured Jev: every row is undecided and carries its open review item.
    expect(res.body.meta.pendingReview).toBe(ROWS);
    expect(res.body.data[0]?.review).toMatchObject({ reason: 'JEV_UNAVAILABLE' });

    expect((await list(ctx, other)).body.data).toEqual([]);
    expect((await request(ctx.app).get('/api/v1/transactions')).status).toBe(401);
  });

  it('pages with a cursor without repeating or skipping rows', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res = await list(ctx, s, `?limit=7${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.status).toBe(200);
      seen.push(...res.body.data.map((t) => t.id));
      cursor = res.body.meta.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(ROWS);
    expect(new Set(seen).size).toBe(ROWS);

    const bad = await list(ctx, s, '?cursor=not-a-cursor');
    expect(bad.status).toBe(400);
  });

  it('filters by date range, kind, category, review state and text', async () => {
    const jev = scripted();
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const all = (await list(ctx, s, '?limit=100')).body.data;

    const ranged = (await list(ctx, s, '?from=2026-12-05&to=2026-12-10&limit=100')).body.data;
    expect(ranged.length).toBeGreaterThan(0);
    expect(ranged.every((t) => t.date >= '2026-12-05' && t.date <= '2026-12-10T')).toBe(true);
    expect(ranged).toHaveLength(
      all.filter((t) => t.date >= '2026-12-05' && t.date < '2026-12-11').length,
    );

    const income = (await list(ctx, s, '?kind=income&limit=100')).body.data;
    expect(income.length).toBeGreaterThan(0);
    expect(income.every((t) => t.kind === 'income')).toBe(true);

    const food = (await list(ctx, s, `?category=${encodeURIComponent('Food & Dining')}`)).body.data;
    expect(food.length).toBeGreaterThan(0);
    expect(food.every((t) => t.category === 'Food & Dining')).toBe(true);

    const pending = await list(ctx, s, '?review=pending&limit=100');
    expect(pending.body.data.every((t) => t.reviewStatus === 'pending' && t.review)).toBe(true);
    expect(pending.body.data).toHaveLength(pending.body.meta.pendingReview);

    const salary = (await list(ctx, s, '?q=salary')).body.data;
    expect(salary.length).toBeGreaterThan(0);
    expect(salary.every((t) => /salary/i.test(t.description))).toBe(true);
    // Text search is literal, not a pattern.
    expect((await list(ctx, s, `?q=${encodeURIComponent('.*')}`)).body.data).toEqual([]);
  });

  it.each([
    ['?from=2026-13-01', 'from'],
    ['?from=2026-12-10&to=2026-12-01', 'to'],
    ['?category=Snacks', 'category'],
    ['?kind=refund', 'kind'],
    ['?limit=500', 'limit'],
  ])('rejects %s', async (query, field) => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await list(ctx, s, query);
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: { code: 'VALIDATION_FAILED' } });
    expect(JSON.stringify(res.body)).toContain(field);
  });
});

describe('PATCH /transactions/:id', () => {
  it('sets a user category that resolves the review item and wins permanently', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const [target] = (await list(ctx, s)).body.data;
    if (!target) throw new Error('no rows');

    const res = await request(ctx.app)
      .patch(`/api/v1/transactions/${target.id}`)
      .set(s.headers)
      .send({ category: 'Groceries' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      category: 'Groceries',
      categorySource: 'user',
      reviewStatus: 'resolved',
      review: null,
    });
    const item = await ReviewItem.findOne({ transactionId: target.id }).lean();
    expect(item).toMatchObject({
      status: 'resolved',
      resolution: { value: 'Groceries', by: 'user' },
    });
    expect((await list(ctx, s)).body.meta.pendingReview).toBe(ROWS - 1);
  });

  it('edits the amount as signed paise and keeps the direction consistent', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const expense = (await list(ctx, s, '?kind=expense')).body.data[0];
    if (!expense) throw new Error('no expense');

    const res = await request(ctx.app)
      .patch(`/api/v1/transactions/${expense.id}`)
      .set(s.headers)
      .send({ amountMinor: 123456 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ amountMinor: 123456, kind: 'income' });
    // The import identity is unchanged, so re-uploading still finds the duplicate.
    const stored = await Transaction.findById(expense.id).lean();
    expect(stored?.dedupeHash).toBeTruthy();

    for (const amountMinor of [0, 12.5, '100']) {
      const bad = await request(ctx.app)
        .patch(`/api/v1/transactions/${expense.id}`)
        .set(s.headers)
        .send({ amountMinor });
      expect(bad.status).toBe(400);
    }
  });

  it('rejects unknown categories, unknown fields and empty bodies', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const [target] = (await list(ctx, s)).body.data;
    for (const body of [{ category: 'Snacks' }, { categorySource: 'user' }, {}]) {
      const res = await request(ctx.app)
        .patch(`/api/v1/transactions/${target?.id}`)
        .set(s.headers)
        .send(body);
      expect(res.status).toBe(400);
    }
    const unchanged = await Transaction.findById(target?.id).lean();
    expect(unchanged).toMatchObject({ category: 'Other', categorySource: 'import' });
  });

  it("returns 404 for another user's row and leaves it unchanged", async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    await importSample(ctx, owner);
    const [target] = (await list(ctx, owner)).body.data;
    const other = await signInNewUser(ctx.app);

    const patch = await request(ctx.app)
      .patch(`/api/v1/transactions/${target?.id}`)
      .set(other.headers)
      .send({ category: 'Travel' });
    expect(patch.status).toBe(404);
    const get = await request(ctx.app).get(`/api/v1/transactions/${target?.id}`).set(other.headers);
    expect(get.status).toBe(404);
    const del = await request(ctx.app)
      .delete(`/api/v1/transactions/${target?.id}`)
      .set(other.headers);
    expect(del.status).toBe(404);
    const similar = await request(ctx.app)
      .post(`/api/v1/transactions/${target?.id}/apply-similar`)
      .set(other.headers);
    expect(similar.status).toBe(404);
    expect(await Transaction.findById(target?.id).lean()).toMatchObject({ category: 'Other' });

    const malformed = await request(ctx.app).get('/api/v1/transactions/nope').set(owner.headers);
    expect(malformed.status).toBe(404);
  });

  it('requires the CSRF token for changes', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const [target] = (await list(ctx, s)).body.data;
    const res = await request(ctx.app)
      .patch(`/api/v1/transactions/${target?.id}`)
      .set('Authorization', `Bearer ${s.accessToken}`)
      .send({ category: 'Travel' });
    expect(res.status).toBe(403);
  });
});

describe('DELETE /transactions/:id', () => {
  it('removes the row and its review items', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const [target] = (await list(ctx, s)).body.data;

    const res = await request(ctx.app).delete(`/api/v1/transactions/${target?.id}`).set(s.headers);
    expect(res.status).toBe(204);
    expect(await Transaction.findById(target?.id)).toBeNull();
    expect(await ReviewItem.countDocuments({ transactionId: target?.id ?? null })).toBe(0);
    expect((await list(ctx, s, '?limit=100')).body.data).toHaveLength(ROWS - 1);
  });
});

describe('POST /transactions/:id/apply-similar', () => {
  async function sameMerchantSetup(ctx: Ctx, s: TestSession) {
    await importSample(ctx, s);
    const rows = (await list(ctx, s, '?limit=100')).body.data;
    const [source, ...rest] = rows;
    if (!source) throw new Error('no rows');
    const chosen = rest.slice(0, 4);
    await Transaction.updateMany(
      { _id: { $in: chosen.map((r) => r.id) } },
      { $set: { merchantKey: source.merchantKey } },
    );
    // Every other row now sharing the merchant (the file may already repeat one).
    const similar = (
      await Transaction.find({
        merchantKey: source.merchantKey,
        _id: { $ne: source.id },
      }).lean()
    ).map((t) => ({ id: String(t._id) }));
    return { source, similar };
  }

  it('needs a category the user chose first', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const { source } = await sameMerchantSetup(ctx, s);
    const res = await request(ctx.app)
      .post(`/api/v1/transactions/${source.id}/apply-similar`)
      .set(s.headers);
    expect(res.status).toBe(409);
  });

  it('re-asks Jev with the correction as the first example and never touches user rows', async () => {
    const jev = scripted();
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    const { source, similar } = await sameMerchantSetup(ctx, s);
    const [userOwned, ...others] = similar;
    if (!userOwned) throw new Error('setup');
    await request(ctx.app)
      .patch(`/api/v1/transactions/${userOwned.id}`)
      .set(s.headers)
      .send({ category: 'Travel' });
    await request(ctx.app)
      .patch(`/api/v1/transactions/${source.id}`)
      .set(s.headers)
      .send({ category: 'Shopping' });
    const before = jev.requests.length;

    const res = await request(ctx.app)
      .post(`/api/v1/transactions/${source.id}/apply-similar`)
      .set(s.headers);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ considered: others.length, degraded: false });

    const sent = jev.requests.slice(before);
    expect(sent).toHaveLength(1);
    const state = sent[0]?.body.state as {
      transactions: unknown[];
      examples: { description: string; category: string }[];
    };
    expect(state.transactions).toHaveLength(others.length);
    expect(state.examples[0]).toEqual({ description: source.description, category: 'Shopping' });
    expect(findPrivacyViolations(state)).toEqual([]);

    expect(await Transaction.findById(userOwned.id).lean()).toMatchObject({
      category: 'Travel',
      categorySource: 'user',
    });
    const after = await Transaction.find({ _id: { $in: others.map((o) => o.id) } }).lean();
    expect(after.every((t) => t.categorySource === 'jev')).toBe(true);
  });

  it('changes nothing and says so when Jev is unavailable', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const { source, similar } = await sameMerchantSetup(ctx, s);
    await request(ctx.app)
      .patch(`/api/v1/transactions/${source.id}`)
      .set(s.headers)
      .send({ category: 'Shopping' });

    const res = await request(ctx.app)
      .post(`/api/v1/transactions/${source.id}/apply-similar`)
      .set(s.headers);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ affected: 0, considered: similar.length, degraded: true });
    const after = await Transaction.find({ _id: { $in: similar.map((r) => r.id) } }).lean();
    expect(after.every((t) => t.category === 'Other' && t.categorySource === 'import')).toBe(true);
  });
});

describe('review queue', () => {
  const items = async (ctx: Ctx, s: TestSession, query = '') => {
    const res = await request(ctx.app).get(`/api/v1/review${query}`).set(s.headers);
    expect(res.status).toBe(200);
    return (res.body as { data: ReviewItemView[] }).data;
  };

  it('lists pending items with their transaction, resolves and dismisses them', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s);
    const pending = await items(ctx, s, '?limit=100');
    expect(pending).toHaveLength(ROWS);
    const [first, second] = pending;
    expect(first?.transaction?.description).toBeTruthy();

    const bad = await request(ctx.app)
      .post(`/api/v1/review/${first?.id}/resolve`)
      .set(s.headers)
      .send({ value: 'Snacks' });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('CATEGORY_UNKNOWN');

    const resolved = await request(ctx.app)
      .post(`/api/v1/review/${first?.id}/resolve`)
      .set(s.headers)
      .send({ value: 'Health' });
    expect(resolved.status).toBe(204);
    expect(await Transaction.findById(first?.transaction?.id).lean()).toMatchObject({
      category: 'Health',
      categorySource: 'user',
      reviewStatus: 'resolved',
    });
    const again = await request(ctx.app)
      .post(`/api/v1/review/${first?.id}/resolve`)
      .set(s.headers)
      .send({ value: 'Health' });
    expect(again.status).toBe(409);

    const dismissed = await request(ctx.app)
      .post(`/api/v1/review/${second?.id}/dismiss`)
      .set(s.headers);
    expect(dismissed.status).toBe(204);
    expect(await Transaction.findById(second?.transaction?.id).lean()).toMatchObject({
      category: 'Other',
      reviewStatus: 'resolved',
    });

    expect(await items(ctx, s, '?limit=100')).toHaveLength(ROWS - 2);
    expect(await items(ctx, s, '?status=resolved')).toHaveLength(1);
    expect(await items(ctx, s, '?status=dismissed')).toHaveLength(1);
  });

  it("hides and protects another user's items", async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    await importSample(ctx, owner);
    const [item] = await items(ctx, owner);
    const other = await signInNewUser(ctx.app);

    expect(await items(ctx, other)).toEqual([]);
    const resolve = await request(ctx.app)
      .post(`/api/v1/review/${item?.id}/resolve`)
      .set(other.headers)
      .send({ value: 'Health' });
    expect(resolve.status).toBe(404);
    const dismiss = await request(ctx.app)
      .post(`/api/v1/review/${item?.id}/dismiss`)
      .set(other.headers);
    expect(dismiss.status).toBe(404);
    expect((await ReviewItem.findById(item?.id).lean())?.status).toBe('pending');
  });
});
