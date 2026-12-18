/**
 * Phase D reminders (§5 read model, plan §2 D6): flag a bill with a due date,
 * roll the date forward monthly, detect "paid this cycle" in code, and let D6
 * decide what to surface — with nothing surfaced when Jev is unavailable.
 */
import type { RemindersResponse, TransactionView } from '@kavo/shared';
import { Types } from 'mongoose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { Transaction } from '../../src/models/Transaction.js';
import { addMonths, utcDay } from '../../src/services/calendar.js';
import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;

const DAY = 24 * 60 * 60 * 1000;
const today = utcDay(new Date());
const offset = (days: number) => new Date(today.getTime() + days * DAY);
const iso = (d: Date) => d.toISOString().slice(0, 10);

let seq = 0;
async function bill(userId: string, date: Date, description: string, merchantKey: string) {
  seq += 1;
  const doc = await Transaction.create({
    userId: new Types.ObjectId(userId),
    batchId: new Types.ObjectId(),
    date,
    description,
    merchantKey,
    amountMinor: -149900,
    kind: 'expense',
    category: 'Bills & Utilities',
    categorySource: 'user',
    reviewStatus: 'none',
    dedupeHash: `r${seq}`,
  });
  return String(doc._id);
}

async function flag(ctx: Ctx, s: TestSession, id: string, due: Date) {
  const res = await request(ctx.app)
    .patch(`/api/v1/transactions/${id}`)
    .set(s.headers)
    .send({ isRecurringFlag: true, recurringDueDate: iso(due) });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body as { data: TransactionView }).data;
}

async function reminders(ctx: Ctx, s: TestSession): Promise<RemindersResponse> {
  const res = await request(ctx.app).get('/api/v1/reminders').set(s.headers);
  expect(res.status).toBe(200);
  return (res.body as { data: RemindersResponse }).data;
}

describe('flagging a bill', () => {
  it('needs a due date, stores it, and clears it when unflagged', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const id = await bill(s.userId, offset(-20), 'BROADBAND BILL', 'broadband');

    const missing = await request(ctx.app)
      .patch(`/api/v1/transactions/${id}`)
      .set(s.headers)
      .send({ isRecurringFlag: true });
    expect(missing.status).toBe(400);

    const flagged = await flag(ctx, s, id, offset(10));
    expect(flagged).toMatchObject({
      isRecurringFlag: true,
      recurringDueDate: `${iso(offset(10))}T00:00:00.000Z`,
    });

    const off = await request(ctx.app)
      .patch(`/api/v1/transactions/${id}`)
      .set(s.headers)
      .send({ isRecurringFlag: false });
    expect(off.body.data).toMatchObject({ isRecurringFlag: false, recurringDueDate: null });
    expect((await reminders(ctx, s)).all).toEqual([]);
  });
});

describe('GET /reminders', () => {
  it('surfaces the unpaid bill due soon and not the one already paid (drill fixtures)', async () => {
    const jev = scriptedJev({ mappings: new Map() });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);

    // Due in 3 days, last paid a month ago: unpaid this cycle.
    const rent = await bill(s.userId, offset(-27), 'NEFT/LANDLORD/RENT', 'landlord');
    await flag(ctx, s, rent, offset(3));
    // Due in 3 days, but this cycle's payment has already posted.
    const phone = await bill(s.userId, offset(-30), 'UPI/MOBILE POSTPAID', 'mobile');
    await bill(s.userId, offset(-1), 'UPI/MOBILE POSTPAID', 'mobile');
    await flag(ctx, s, phone, offset(3));
    // Due in 20 days.
    const gym = await bill(s.userId, offset(-10), 'POS GYM MEMBERSHIP', 'gym');
    await flag(ctx, s, gym, offset(20));

    const res = await reminders(ctx, s);
    expect(res.degraded).toBe(false);
    expect(res.all.map((r) => r.description)).toEqual([
      'NEFT/LANDLORD/RENT',
      'UPI/MOBILE POSTPAID',
      'POS GYM MEMBERSHIP',
    ]);
    expect(res.dueSoon.map((r) => r.description)).toEqual(['NEFT/LANDLORD/RENT']);
    expect(res.dueSoon[0]).toMatchObject({
      daysUntilDue: 3,
      paidThisCycle: false,
      priority: 'high',
    });
    expect(res.all.find((r) => r.description === 'UPI/MOBILE POSTPAID')).toMatchObject({
      paidThisCycle: true,
      surfaced: false,
    });

    // No amounts or numbers leave: day counts and paid/unpaid facts as text.
    const state = jev.requests.at(-1)?.body.state as { reminders: Record<string, unknown>[] };
    expect(findPrivacyViolations(state)).toEqual([]);
    const wire = JSON.stringify(state);
    expect(wire).not.toContain('1499');
    expect(state.reminders.map((r) => r.dueIn)).toEqual(
      expect.arrayContaining(['due in 3 days', 'due in 20 days']),
    );
  });

  it('rolls a past due date forward month by month, keeping the day', async () => {
    const ctx = buildTestApp({ decisionLayer: scriptedJev({ mappings: new Map() }).layer });
    const s = await signInNewUser(ctx.app);
    const id = await bill(s.userId, offset(-70), 'EMI LOAN ACCOUNT', 'emi');
    const firstDue = offset(-65);
    await flag(ctx, s, id, firstDue);

    const [r] = (await reminders(ctx, s)).all;
    let expected = firstDue;
    for (let k = 1; expected < today; k++) expected = addMonths(firstDue, k);
    expect(r?.nextDueDate).toBe(expected.toISOString());
    expect(r?.daysUntilDue).toBeGreaterThanOrEqual(0);
    expect(r?.daysUntilDue).toBeLessThanOrEqual(31);
  });

  it('surfaces nothing when Jev is unavailable, but still lists every bill', async () => {
    const ctx = buildTestApp(); // unconfigured
    const s = await signInNewUser(ctx.app);
    const id = await bill(s.userId, offset(-27), 'NEFT/LANDLORD/RENT', 'landlord');
    await flag(ctx, s, id, offset(2));
    const res = await reminders(ctx, s);
    expect(res).toMatchObject({ degraded: true, dueSoon: [] });
    expect(res.all).toHaveLength(1);
    expect(res.all[0]).toMatchObject({ surfaced: false, priority: null, daysUntilDue: 2 });
  });

  it("never shows another user's reminders", async () => {
    const ctx = buildTestApp();
    const owner = await signInNewUser(ctx.app);
    const id = await bill(owner.userId, offset(-27), 'NEFT/LANDLORD/RENT', 'landlord');
    await flag(ctx, owner, id, offset(2));
    const other = await signInNewUser(ctx.app);
    expect(await reminders(ctx, other)).toEqual({ dueSoon: [], all: [], degraded: false });
    expect((await request(ctx.app).get('/api/v1/reminders')).status).toBe(401);
  });
});
