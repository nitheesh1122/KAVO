/**
 * Preset statement layouts (A21): an exact header match is read without D1
 * and without questions; anything else still goes to D1 or the user.
 */
import type { UploadBatchView } from '@kavo/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { Transaction } from '../../src/models/Transaction.js';
import { findLayout } from '../../src/services/ingest/layouts.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { signInNewUser, type TestSession } from '../helpers/session.js';

useTestDb();

type Ctx = ReturnType<typeof buildTestApp>;

/** Dates that are all ambiguous (every part ≤ 12): the preset must settle the order. */
const TEMPLATE_ROWS = [
  '01/12/2026,NEFT/ACME LTD/SALARY,"85,000.00"',
  '03/12/2026,UPI/CORNER STORE/Groceries,-344.19',
  '05/12/2026,POS CITY PHARMACY,-1250.5',
];

async function uploadText(ctx: Ctx, s: TestSession, text: string): Promise<UploadBatchView> {
  const res = await request(ctx.app)
    .post('/api/v1/uploads')
    .set(s.headers)
    .attach('file', Buffer.from(text, 'utf8'), { filename: 'mine.csv', contentType: 'text/csv' });
  expect(res.status, JSON.stringify(res.body)).toBe(202);
  await ctx.drain();
  const id = (res.body as { data: { batchId: string } }).data.batchId;
  return (
    (await request(ctx.app).get(`/api/v1/uploads/${id}`).set(s.headers)).body as {
      data: UploadBatchView;
    }
  ).data;
}

describe('preset layouts', () => {
  it('reads the Kavo template with no questions and no D1 call', async () => {
    const jev = scriptedJev({ mappings: new Map() });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);

    const batch = await uploadText(
      ctx,
      s,
      ['Date,Description,Amount', ...TEMPLATE_ROWS].join('\r\n'),
    );
    expect(batch).toMatchObject({
      status: 'done',
      layout: 'Kavo template',
      dateFormat: 'DD/MM/YYYY',
      columnMapping: { date: 'Date', description: 'Description', amount: 'Amount' },
      counts: { total: 3, imported: 3, duplicates: 0, failed: 0 },
    });
    // Only categorisation reached Jev; the column mapping did not.
    expect(jev.requests.every((r) => !('headers' in (r.body.state as object)))).toBe(true);

    const rows = await Transaction.find({ userId: s.userId }).sort({ date: 1 }).lean();
    expect(rows.map((r) => [r.date.toISOString().slice(0, 10), r.amountMinor])).toEqual([
      ['2026-12-01', 8500000],
      ['2026-12-03', -34419],
      ['2026-12-05', -125050],
    ]);
  });

  it('ignores case and spacing in the header row, and works without Jev', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const batch = await uploadText(
      ctx,
      s,
      [' date , DESCRIPTION,amount ', ...TEMPLATE_ROWS].join('\n'),
    );
    expect(batch.status).toBe('done');
    expect(batch.layout).toBe('Kavo template');
    expect(batch.counts.imported).toBe(3);
  });

  it('does not match a header row that is only similar', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    for (const header of [
      'Date,Description,Amount,Balance',
      'Description,Date,Amount',
      'Txn Date,Description,Amount',
    ]) {
      const batch = await uploadText(ctx, s, [header, '01/12/2026,X,-1.00'].join('\n'));
      expect(batch.layout).toBeNull();
      expect(batch.status).toBe('needs_confirmation');
    }
    expect(findLayout(['Date', 'Narration', 'Amount'])).toBeNull();
  });
});
