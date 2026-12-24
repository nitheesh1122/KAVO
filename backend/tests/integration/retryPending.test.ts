/**
 * §10.1 retry job: rows left undecided during an outage (`Other` + pending
 * review, categorySource `import`) get a real Jev decision later — never a
 * rule-based guess, and never over a user's own edit.
 */
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createLogger } from '../../src/config/logger.js';
import { scheduleRetryJob } from '../../src/jobs/retryPending.js';
import { ReviewItem } from '../../src/models/ReviewItem.js';
import { Transaction } from '../../src/models/Transaction.js';
import { UploadBatch } from '../../src/models/UploadBatch.js';
import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { createRetryService } from '../../src/services/retryPending.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { buildLayer, scriptedJev } from '../helpers/jev.js';
import { sample } from '../helpers/samples.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

const logger = createLogger('silent');
const FILE = 'b-2026-12.csv';

/** Imports a sample with no Jev available, so every row is left undecided. */
async function importUndecided(): Promise<{ s: TestSession; batchId: string }> {
  const ctx = buildTestApp();
  const s = await signInNewUser(ctx.app);
  const res = await request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', sample(FILE).buffer, { filename: FILE, contentType: 'text/csv' });
  const batchId = (res.body as { data: { batchId: string } }).data.batchId;
  await ctx.drain();
  await request(ctx.app)
    .post(`/api/v1/uploads/${batchId}/mapping`)
    .set(s.headers)
    .send({ mapping: sample(FILE).entry.mapping });
  await ctx.drain();
  return { s, batchId };
}

describe('retry job', () => {
  it('gives undecided rows a Jev decision and settles their review items', async () => {
    const { s, batchId } = await importUndecided();
    const rows = sample(FILE).entry.validRows;
    expect(await Transaction.countDocuments({ userId: s.userId, categorySource: 'import' })).toBe(
      rows,
    );
    expect((await UploadBatch.findById(batchId).lean())?.decisionStats?.degraded).toBe(true);
    const amountsBefore = (
      await Transaction.find({ userId: s.userId }).sort({ _id: 1 }).lean()
    ).map((t) => [t.amountMinor, t.date.toISOString(), t.description]);

    const jev = scriptedJev({ mappings: new Map() });
    const result = await createRetryService({ decisionLayer: jev.layer, logger }).runOnce();
    expect(result).toEqual({ attempted: rows, decided: rows, stillPending: 0 });

    const after = await Transaction.find({ userId: s.userId }).sort({ _id: 1 }).lean();
    expect(after.every((t) => t.categorySource === 'jev')).toBe(true);
    // Only the decision fields change; amounts, dates and descriptions are untouched.
    expect(after.map((t) => [t.amountMinor, t.date.toISOString(), t.description])).toEqual(
      amountsBefore,
    );

    // The policy bands apply exactly as at upload time: high → settled, else still reviewed.
    const settled = after.filter((t) => t.reviewStatus === 'none');
    const flagged = after.filter((t) => t.reviewStatus === 'pending');
    expect(settled.length).toBeGreaterThan(0);
    expect(flagged.length).toBeGreaterThan(0);
    for (const t of settled) {
      const item = await ReviewItem.findOne({ transactionId: t._id }).lean();
      expect(item).toMatchObject({
        status: 'resolved',
        resolution: { by: 'jev', value: t.category },
      });
    }
    for (const t of flagged) {
      const item = await ReviewItem.findOne({ transactionId: t._id }).lean();
      expect(item?.status).toBe('pending');
      expect(['MEDIUM_CONFIDENCE', 'LOW_CONFIDENCE']).toContain(item?.reason);
    }

    const batch = await UploadBatch.findById(batchId).lean();
    expect(batch?.decisionStats).toMatchObject({
      degraded: false,
      reviewCount: flagged.length,
    });
    expect(batch?.decisionStats?.calls).toBeGreaterThan(0);

    // Nothing left to do on the next run.
    expect(await createRetryService({ decisionLayer: jev.layer, logger }).runOnce()).toEqual({
      attempted: 0,
      decided: 0,
      stillPending: 0,
    });
  });

  it('never overwrites a category the user set in the meantime', async () => {
    const { s } = await importUndecided();
    const edited = await Transaction.findOneAndUpdate(
      { userId: s.userId },
      { $set: { category: 'Travel', categorySource: 'user', reviewStatus: 'resolved' } },
      { returnDocument: 'after' },
    ).lean();

    const jev = scriptedJev({ mappings: new Map() });
    const result = await createRetryService({ decisionLayer: jev.layer, logger }).runOnce();
    expect(result.attempted).toBe(sample(FILE).entry.validRows - 1);

    const again = await Transaction.findById(edited?._id).lean();
    expect(again).toMatchObject({ category: 'Travel', categorySource: 'user' });
  });

  it('does nothing while Jev is unconfigured', async () => {
    const { s } = await importUndecided();
    const { layer } = buildLayer();
    const off = { ...layer, breakerStatus: () => 'unconfigured' as const };
    const result = await createRetryService({ decisionLayer: off, logger }).runOnce();
    expect(result).toEqual({ attempted: 0, decided: 0, stillPending: 0, skipped: 'unconfigured' });
    expect(await Transaction.countDocuments({ userId: s.userId, categorySource: 'import' })).toBe(
      sample(FILE).entry.validRows,
    );
  });

  it('leaves rows pending, with no guess, when Jev is still down', async () => {
    const { s, batchId } = await importUndecided();
    const { layer, transport } = buildLayer(Array.from({ length: 50 }, () => 500));
    const result = await createRetryService({ decisionLayer: layer, logger }).runOnce();

    const rows = sample(FILE).entry.validRows;
    expect(result).toEqual({ attempted: rows, decided: 0, stillPending: rows });
    expect(transport.requests.length).toBeGreaterThan(0);
    const after = await Transaction.find({ userId: s.userId }).lean();
    expect(after.every((t) => t.category === 'Other' && t.categorySource === 'import')).toBe(true);
    expect(await ReviewItem.countDocuments({ batchId, status: 'pending' })).toBe(rows);
    expect((await UploadBatch.findById(batchId).lean())?.decisionStats?.degraded).toBe(true);
  });

  it('sends only privacy-safe state and honours the per-run cap', async () => {
    const { s } = await importUndecided();
    const jev = scriptedJev({ mappings: new Map() });
    const result = await createRetryService({
      decisionLayer: jev.layer,
      logger,
      maxRowsPerRun: 10,
    }).runOnce();
    expect(result.attempted).toBe(10);

    const amounts = (await Transaction.find({ userId: s.userId }).lean()).map((t) =>
      (Math.abs(t.amountMinor) / 100).toFixed(2),
    );
    for (const req of jev.requests) {
      expect(findPrivacyViolations(req.body.state)).toEqual([]);
      const wire = JSON.stringify(req.body);
      for (const amount of amounts) expect(wire.includes(amount), `leaked ${amount}`).toBe(false);
      expect(wire).not.toContain(s.userId);
    }
  });
});

describe('retry scheduler', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('runs after boot and on the interval, never overlapping, surviving failures', async () => {
    vi.useFakeTimers();
    let calls = 0;
    let release: () => void = () => undefined;
    const runOnce = vi.fn(() => {
      calls += 1;
      if (calls === 2) return Promise.reject(new Error('boom'));
      return new Promise<never>((resolve) => {
        release = () => resolve(undefined as never);
      });
    });
    const job = scheduleRetryJob({ runOnce } as never, logger, {
      intervalMs: 1000,
      firstRunMs: 10,
    });

    await vi.advanceTimersByTimeAsync(10);
    expect(runOnce).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000); // still running: ticks are skipped
    expect(runOnce).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(1000);
    expect(runOnce).toHaveBeenCalledTimes(2); // this run rejects and is logged
    await vi.advanceTimersByTimeAsync(1000);
    expect(runOnce).toHaveBeenCalledTimes(3);
    job.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runOnce).toHaveBeenCalledTimes(3);
  });
});

describe('retry backoff (REL-1, DECISIONS.md A26)', () => {
  /** A Jev that answers every call but never with a usable category (like a refusal). */
  const refusingLayer = () => buildLayer([]).layer;

  it('backs off rows that stay undecided instead of re-asking every run', async () => {
    const { s } = await importUndecided();
    const rows = sample(FILE).entry.validRows;
    let clock = new Date('2026-12-01T00:00:00Z');
    const retry = createRetryService({ decisionLayer: refusingLayer(), logger, now: () => clock });

    expect(await retry.runOnce()).toEqual({ attempted: rows, decided: 0, stillPending: rows });
    const after = await Transaction.find({ userId: s.userId }).lean();
    expect(after.every((t) => t.decisionAttempts === 1)).toBe(true);
    expect(after.every((t) => t.nextDecisionAt?.getTime() === clock.getTime() + 15 * 60_000)).toBe(
      true,
    );
    // Still undecided and still in review: nothing is discarded or guessed.
    expect(after.every((t) => t.category === 'Other' && t.reviewStatus === 'pending')).toBe(true);

    // Immediately again: everything is waiting.
    expect((await retry.runOnce()).attempted).toBe(0);

    // After the wait the rows are asked again and the next wait doubles.
    clock = new Date(clock.getTime() + 16 * 60_000);
    expect((await retry.runOnce()).attempted).toBe(rows);
    const again = await Transaction.findOne({ userId: s.userId }).lean();
    expect(again?.decisionAttempts).toBe(2);
    expect(again?.nextDecisionAt?.getTime()).toBe(clock.getTime() + 30 * 60_000);
  });

  it('caps the wait at one day', async () => {
    const { nextDecisionDelayMs } = await import('../../src/services/retryPending.js');
    expect(nextDecisionDelayMs(1)).toBe(15 * 60_000);
    expect(nextDecisionDelayMs(3)).toBe(60 * 60_000);
    expect(nextDecisionDelayMs(50)).toBe(24 * 60 * 60_000);
  });

  it('does not let rows that can never be decided block other users (head-of-line)', async () => {
    const stuck = await importUndecided();
    const later = await importUndecided();
    const rows = sample(FILE).entry.validRows;
    const clock = new Date('2026-12-01T00:00:00Z');
    const retry = createRetryService({
      decisionLayer: refusingLayer(),
      logger,
      maxRowsPerRun: rows,
      now: () => clock,
    });

    await retry.runOnce(); // the oldest rows (first user) are tried and back off
    expect(await Transaction.countDocuments({ userId: stuck.s.userId, decisionAttempts: 1 })).toBe(
      rows,
    );
    await retry.runOnce(); // the same run cadence now reaches the second user's rows
    expect(await Transaction.countDocuments({ userId: later.s.userId, decisionAttempts: 1 })).toBe(
      rows,
    );
  });
});
