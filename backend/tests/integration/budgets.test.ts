/**
 * Phase D budgets (§5.7, §6, plan §2 D5): CRUD scoped to the user, month
 * arithmetic in code, ONE D5 call for every budget, stale labels instead of
 * guesses, and nothing but ratios and day counts sent to Jev.
 */
import type { BudgetStatusResponse, BudgetView, Category } from '@kavo/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { Transaction } from '../../src/models/Transaction.js';
import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { buildLayer, scriptedJev } from '../helpers/jev.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;

let seq = 0;
async function spend(userId: string, day: string, category: Category, rupees: number) {
  seq += 1;
  await Transaction.create({
    userId: new Types.ObjectId(userId),
    batchId: new Types.ObjectId(),
    date: new Date(`${day}T00:00:00.000Z`),
    description: `${category} purchase ${seq}`,
    merchantKey: `m${seq}`,
    amountMinor: -rupees * 100,
    kind: 'expense',
    category,
    categorySource: 'user',
    reviewStatus: 'none',
    dedupeHash: `h${seq}`,
  });
}

async function createBudget(ctx: Ctx, s: TestSession, category: string, rupees: number) {
  const res = await request(ctx.app)
    .post('/api/v1/budgets')
    .set(s.headers)
    .send({ category, limitMinor: rupees * 100 });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { data: BudgetView }).data;
}

async function status(ctx: Ctx, s: TestSession, query = '?month=10&year=2026') {
  const res = await request(ctx.app).get(`/api/v1/budgets/status${query}`).set(s.headers);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { data: BudgetStatusResponse }).data;
}

/** October 2026 (a past month, so all 31 days have passed) plus September history. */
async function seedOctober(userId: string) {
  await spend(userId, '2026-09-10', 'Food & Dining', 7000);
  await spend(userId, '2026-10-03', 'Food & Dining', 5000);
  await spend(userId, '2026-10-20', 'Food & Dining', 4500);
  await spend(userId, '2026-10-08', 'Groceries', 3000);
  await spend(userId, '2026-10-15', 'Travel', 12000);
}

describe('budget rules', () => {
  it('creates, lists, updates and deletes the user’s own budgets', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const food = await createBudget(ctx, s, 'Food & Dining', 10000);
    expect(food).toMatchObject({ category: 'Food & Dining', limitMinor: 1000000, isActive: true });

    const dup = await request(ctx.app)
      .post('/api/v1/budgets')
      .set(s.headers)
      .send({ category: 'Food & Dining', limitMinor: 500000 });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('BUDGET_EXISTS');

    const patched = await request(ctx.app)
      .patch(`/api/v1/budgets/${food.id}`)
      .set(s.headers)
      .send({ limitMinor: 1200000, isActive: false });
    expect(patched.body.data).toMatchObject({ limitMinor: 1200000, isActive: false });

    const list = await request(ctx.app).get('/api/v1/budgets').set(s.headers);
    expect(list.body.data).toHaveLength(1);

    const del = await request(ctx.app).delete(`/api/v1/budgets/${food.id}`).set(s.headers);
    expect(del.status).toBe(204);
    expect((await request(ctx.app).get('/api/v1/budgets').set(s.headers)).body.data).toEqual([]);
  });

  it.each([
    [{ category: 'Income', limitMinor: 100 }],
    [{ category: 'Snacks', limitMinor: 100 }],
    [{ category: 'Travel', limitMinor: 0 }],
    [{ category: 'Travel', limitMinor: 12.5 }],
    [{ category: 'Travel', limitMinor: 100, isActive: true }],
  ])('rejects %j', async (body) => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const res = await request(ctx.app).post('/api/v1/budgets').set(s.headers).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });

  it("hides and protects another user's budgets", async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    const budget = await createBudget(ctx, owner, 'Travel', 5000);
    const other = await signInNewUser(ctx.app);

    expect((await request(ctx.app).get('/api/v1/budgets').set(other.headers)).body.data).toEqual(
      [],
    );
    const patch = await request(ctx.app)
      .patch(`/api/v1/budgets/${budget.id}`)
      .set(other.headers)
      .send({ limitMinor: 1 });
    expect(patch.status).toBe(404);
    expect(
      (await request(ctx.app).delete(`/api/v1/budgets/${budget.id}`).set(other.headers)).status,
    ).toBe(404);
    expect((await status(ctx, other)).budgets).toEqual([]);

    const noCsrf = await request(ctx.app)
      .post('/api/v1/budgets')
      .set('Authorization', `Bearer ${owner.accessToken}`)
      .send({ category: 'Health', limitMinor: 100 });
    expect(noCsrf.status).toBe(403);
    expect((await request(ctx.app).get('/api/v1/budgets')).status).toBe(401);
  });
});

describe('GET /budgets/status', () => {
  it('does the month arithmetic in code and rates every budget in one call', async () => {
    const jev = scriptedJev({ mappings: new Map() });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    await seedOctober(s.userId);
    await createBudget(ctx, s, 'Food & Dining', 10000);
    await createBudget(ctx, s, 'Groceries', 10000);
    await createBudget(ctx, s, 'Travel', 10000);
    const paused = await createBudget(ctx, s, 'Health', 10000);
    await request(ctx.app)
      .patch(`/api/v1/budgets/${paused.id}`)
      .set(s.headers)
      .send({ isActive: false });

    const before = jev.requests.length;
    const res = await status(ctx, s);
    expect(jev.requests.length - before).toBe(1);
    expect(res).toMatchObject({
      year: 2026,
      month: 10,
      daysElapsed: 31,
      daysInMonth: 31,
      degraded: false,
    });

    const by = Object.fromEntries(res.budgets.map((b) => [b.category, b]));
    expect(Object.keys(by).sort()).toEqual(['Food & Dining', 'Groceries', 'Travel']);
    expect(by['Food & Dining']).toMatchObject({
      spentMinor: 950000,
      remainingMinor: 50000,
      pct: 95,
      severity: { label: 'close', willExceed: false },
      stale: false,
    });
    expect(by.Groceries).toMatchObject({
      spentMinor: 300000,
      pct: 30,
      severity: { label: 'on_track' },
    });
    expect(by.Travel).toMatchObject({
      spentMinor: 1200000,
      remainingMinor: -200000,
      pct: 120,
      severity: { label: 'over', willExceed: true },
    });

    // Ratios and day counts only: no numbers, no amounts, no identity.
    const state = jev.requests.at(-1)?.body.state as { budgets: Record<string, unknown>[] };
    expect(findPrivacyViolations(state)).toEqual([]);
    const wire = JSON.stringify(state);
    for (const amount of ['9500', '9,500', '10000', '10,000', '12000', '3000', '7000']) {
      expect(wire.includes(amount), `leaked ${amount}`).toBe(false);
    }
    expect(state.budgets[0]).toEqual({
      category: 'Food & Dining',
      used: '95% of the monthly limit used',
      monthProgress: '31 of 31 days of the month have passed',
      pace: 'at this pace the month would end at about 95% of the monthly limit',
      previousMonths: ['1 month(s) ago: 70% of the monthly limit'],
    });
  });

  it('keeps the last label as stale when Jev is unsure or unavailable — never a guess', async () => {
    const jev = scriptedJev({ mappings: new Map() });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    await seedOctober(s.userId);
    await createBudget(ctx, s, 'Food & Dining', 10000);
    await status(ctx, s);

    // Same user and data, now with Jev unsure (confidence below the D5 cutoff).
    const unsure = scriptedJev({ mappings: new Map(), severityConfidence: 0.4 });
    const ctx2 = buildTestApp({ decisionLayer: unsure.layer });
    const stale = await request(ctx2.app)
      .get('/api/v1/budgets/status?month=10&year=2026')
      .set(s.headers);
    expect(stale.body.data.budgets[0]).toMatchObject({ severity: { label: 'close' }, stale: true });

    // Jev down: same stale label, and the response says so.
    const down = buildLayer(Array.from({ length: 10 }, () => 503));
    const ctx3 = buildTestApp({ decisionLayer: down.layer });
    const res3 = await request(ctx3.app)
      .get('/api/v1/budgets/status?month=10&year=2026')
      .set(s.headers);
    expect(res3.body.data).toMatchObject({ degraded: true });
    expect(res3.body.data.budgets[0]).toMatchObject({ severity: { label: 'close' }, stale: true });
  });

  it('shows no label at all when no rating has ever been made', async () => {
    const ctx = buildTestApp(); // unconfigured Jev
    const s = await signInNewUser(ctx.app);
    await seedOctober(s.userId);
    await createBudget(ctx, s, 'Travel', 10000);
    const res = await status(ctx, s);
    expect(res.degraded).toBe(true);
    expect(res.budgets[0]).toMatchObject({ pct: 120, severity: null, stale: false });
  });

  it('defaults to the latest month with data and validates the query', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    await seedOctober(s.userId);
    await createBudget(ctx, s, 'Travel', 10000);
    const res = await status(ctx, s, '');
    expect(res).toMatchObject({ year: 2026, month: 10 });

    for (const q of ['?month=13&year=2026', '?month=10', '?year=2026']) {
      const bad = await request(ctx.app).get(`/api/v1/budgets/status${q}`).set(s.headers);
      expect(bad.status).toBe(400);
    }
  });
});

describe('status reads (PERF-3)', () => {
  it('does not rewrite an unchanged severity label on every read', async () => {
    const { Budget } = await import('../../src/models/Budget.js');
    const jev = scriptedJev({ mappings: new Map() });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    await seedOctober(s.userId);
    await createBudget(ctx, s, 'Food & Dining', 10000);

    await status(ctx, s);
    const first = (await Budget.findOne({ userId: s.userId }).lean())?.lastSeverity?.at;
    expect(first).toBeInstanceOf(Date);
    await new Promise((resolve) => setTimeout(resolve, 5));
    await status(ctx, s);
    const second = (await Budget.findOne({ userId: s.userId }).lean())?.lastSeverity?.at;
    expect(second?.getTime()).toBe(first?.getTime());
  });
});
