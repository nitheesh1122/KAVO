/**
 * Phase C dashboard (§6, A20) including the DoD reconciliation checks: the
 * dashboard's figures must agree, to the paisa, with the statement totals in
 * the sample manifest and with the transactions list.
 */
import type {
  CategoryTotal,
  DashboardSummary,
  Insight,
  TransactionView,
  TrendPoint,
} from '@kavo/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { Transaction } from '../../src/models/Transaction.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { manifest, sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;

function scripted() {
  return scriptedJev({
    mappings: new Map(
      manifest.map((m) => [sampleHeaders(m.file).join('|'), m.mapping as Record<string, string>]),
    ),
  });
}

async function importSample(ctx: Ctx, s: TestSession, file: string) {
  const res = await request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', sample(file).buffer, { filename: file, contentType: 'text/csv' });
  expect(res.status).toBe(202);
  await ctx.drain();
  const id = (res.body as { data: { batchId: string } }).data.batchId;
  const batch = await request(ctx.app).get(`/api/v1/uploads/${id}`).set(s.headers);
  if ((batch.body as { data: { status: string } }).data.status === 'needs_confirmation') {
    await request(ctx.app)
      .post(`/api/v1/uploads/${id}/mapping`)
      .set(s.headers)
      .send({ mapping: sample(file).entry.mapping, dateFormat: 'DD/MM/YYYY' });
    await ctx.drain();
  }
}

async function get<T>(ctx: Ctx, s: TestSession, path: string): Promise<T> {
  const res = await request(ctx.app).get(`/api/v1${path}`).set(s.headers);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { data: T }).data;
}

async function allTransactions(ctx: Ctx, s: TestSession): Promise<TransactionView[]> {
  const rows: TransactionView[] = [];
  let cursor: string | null = null;
  do {
    const res = await request(ctx.app)
      .get(`/api/v1/transactions?limit=100${cursor ? `&cursor=${cursor}` : ''}`)
      .set(s.headers);
    const body = res.body as { data: TransactionView[]; meta: { nextCursor: string | null } };
    rows.push(...body.data);
    cursor = body.meta.nextCursor;
  } while (cursor);
  return rows;
}

describe('reconciliation (Phase C DoD)', () => {
  const files = manifest.filter((m) => m.file !== 'a-2026-10-11-overlap.csv');

  it.each(files.map((m) => [m.file]))('%s: dashboard totals match the statement', async (file) => {
    const entry = sample(file).entry;
    const ctx = buildTestApp({ decisionLayer: scripted().layer });
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s, file);

    const summary = await get<DashboardSummary>(ctx, s, '/dashboard/summary');
    // Every imported row is income, expense or transfer: together they are the statement.
    expect(summary.count).toBe(entry.validRows);
    expect(summary.netMinor + summary.transferNetMinor).toBe(
      entry.totals.creditMinor + entry.totals.debitMinor,
    );
    expect(summary.netMinor).toBe(summary.totalIncomeMinor + summary.totalExpenseMinor);
    expect(summary.totalIncomeMinor).toBeGreaterThanOrEqual(0);
    expect(summary.totalExpenseMinor).toBeLessThanOrEqual(0);

    // The transactions list adds up to the same figures.
    const rows = await allTransactions(ctx, s);
    const sum = (kind: string) =>
      rows.filter((r) => r.kind === kind).reduce((n, r) => n + r.amountMinor, 0);
    expect(rows).toHaveLength(summary.count);
    expect(sum('income')).toBe(summary.totalIncomeMinor);
    expect(sum('expense')).toBe(summary.totalExpenseMinor);
    expect(sum('transfer')).toBe(summary.transferNetMinor);

    // Categories split spending exactly; shares cover the whole.
    const categories = await get<CategoryTotal[]>(ctx, s, '/dashboard/by-category');
    expect(categories.reduce((n, c) => n + c.totalMinor, 0)).toBe(summary.totalExpenseMinor);
    const shares = categories.reduce((n, c) => n + c.shareBp, 0);
    expect(Math.abs(shares - 10000)).toBeLessThanOrEqual(categories.length);
    for (const c of categories) expect(Number.isInteger(c.totalMinor)).toBe(true);

    // The trend over the statement's months adds up to the same income and spending.
    const trend = await get<TrendPoint[]>(ctx, s, '/dashboard/trend?months=12');
    expect(trend.reduce((n, p) => n + p.incomeMinor, 0)).toBe(summary.totalIncomeMinor);
    expect(trend.reduce((n, p) => n + p.expenseMinor, 0)).toBe(summary.totalExpenseMinor);
  });

  it('counts overlapping statements once', async () => {
    const ctx = buildTestApp({ decisionLayer: scripted().layer });
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s, 'a-2026-10.csv');
    const before = await get<DashboardSummary>(ctx, s, '/dashboard/summary');
    await importSample(ctx, s, 'a-2026-10.csv');
    expect(await get<DashboardSummary>(ctx, s, '/dashboard/summary')).toEqual(before);
  });
});

describe('ranges, trend and isolation', () => {
  it('filters by date range and keeps users apart', async () => {
    const ctx = buildTestApp({ decisionLayer: scripted().layer });
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s, 'b-2026-12.csv');
    const other = await signInNewUser(ctx.app);

    const all = await get<DashboardSummary>(ctx, s, '/dashboard/summary');
    const firstWeek = await get<DashboardSummary>(
      ctx,
      s,
      '/dashboard/summary?from=2026-12-01&to=2026-12-07',
    );
    expect(firstWeek.count).toBeGreaterThan(0);
    expect(firstWeek.count).toBeLessThan(all.count);
    const rows = (await allTransactions(ctx, s)).filter((r) => r.date < '2026-12-08');
    expect(firstWeek.count).toBe(rows.length);

    expect(await get<DashboardSummary>(ctx, other, '/dashboard/summary')).toEqual({
      totalIncomeMinor: 0,
      totalExpenseMinor: 0,
      netMinor: 0,
      transferNetMinor: 0,
      count: 0,
    });
    expect(await get(ctx, other, '/dashboard/by-category')).toEqual([]);
    expect(await get(ctx, other, '/dashboard/insights')).toEqual([]);
    expect(await get(ctx, other, '/dashboard/bounds')).toEqual({ earliest: null, latest: null });
    expect((await request(ctx.app).get('/api/v1/dashboard/summary')).status).toBe(401);
  });

  it('fills the trend with zero months, ending at the latest data', async () => {
    const ctx = buildTestApp({ decisionLayer: scripted().layer });
    const s = await signInNewUser(ctx.app);
    await importSample(ctx, s, 'd-2026-09.csv');
    await importSample(ctx, s, 'b-2026-12.csv');

    const trend = await get<TrendPoint[]>(ctx, s, '/dashboard/trend');
    expect(trend.map((p) => `${p.year}-${p.month}`)).toEqual([
      '2026-7',
      '2026-8',
      '2026-9',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(trend.find((p) => p.month === 10)).toMatchObject({ incomeMinor: 0, expenseMinor: 0 });
    expect(trend.find((p) => p.month === 9)?.incomeMinor).toBeGreaterThan(0);

    const anchored = await get<TrendPoint[]>(ctx, s, '/dashboard/trend?months=2&to=2026-10-15');
    expect(anchored.map((p) => p.month)).toEqual([9, 10]);
    expect(await get(ctx, s, '/dashboard/bounds')).toEqual({
      earliest: '2026-09-01T00:00:00.000Z',
      latest: expect.stringMatching(/^2026-12-/) as unknown,
    });
  });

  it.each([
    ['/dashboard/summary?from=2026-02-30', 400],
    ['/dashboard/summary?from=2026-12-10&to=2026-12-01', 400],
    ['/dashboard/trend?months=0', 400],
    ['/dashboard/trend?months=13', 400],
    ['/dashboard/insights?month=2026-13', 400],
  ])('rejects %s', async (path, status) => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await request(ctx.app).get(`/api/v1${path}`).set(s.headers);
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('insight strip', () => {
  /** Inserts hand-made rows so every expected line can be worked out by hand. */
  async function seed(userId: string) {
    const batchId = new Types.ObjectId();
    let n = 0;
    const row = (day: string, amountMinor: number, category: string, kind = 'expense') => ({
      userId: new Types.ObjectId(userId),
      batchId,
      date: new Date(`${day}T00:00:00.000Z`),
      description: `row ${++n}`,
      merchantKey: `m${n}`,
      amountMinor,
      kind,
      category,
      categorySource: 'user',
      reviewStatus: 'none',
      dedupeHash: `hash-${n}`,
    });
    await Transaction.insertMany([
      row('2026-10-01', 5000000, 'Income', 'income'),
      row('2026-10-05', -100000, 'Food & Dining'),
      row('2026-10-09', -50000, 'Groceries'),
      row('2026-10-20', -999999, 'Other', 'transfer'),
      row('2026-11-01', 5000000, 'Income', 'income'),
      row('2026-11-03', -60000, 'Food & Dining'),
      row('2026-11-18', -63000, 'Food & Dining'),
      row('2026-11-21', -200000, 'Travel'),
    ]);
  }

  it('compares the month with the one before, in plain words', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await seed(s.userId);

    const lines = await get<Insight[]>(ctx, s, '/dashboard/insights');
    // Spending: Oct 1,500.00 → Nov 3,230.00 = +115.3% → 115. Transfers are not spending.
    expect(lines).toEqual([
      { kind: 'spending_change', text: 'Spending up 115% vs October', deltaPct: 115 },
      { kind: 'income_change', text: 'Income about the same as October', deltaPct: 0 },
      {
        kind: 'category_new',
        text: 'New spending on Travel this month',
        deltaPct: null,
        category: 'Travel',
      },
      {
        kind: 'category_change',
        text: 'Groceries down 100% vs October',
        deltaPct: -100,
        category: 'Groceries',
      },
      {
        kind: 'category_change',
        text: 'Food & Dining up 23% vs October',
        deltaPct: 23,
        category: 'Food & Dining',
      },
    ]);

    const october = await get<Insight[]>(ctx, s, '/dashboard/insights?month=2026-10');
    expect(october.map((l) => l.kind)).toEqual(['category_new', 'category_new']);
  });
});
