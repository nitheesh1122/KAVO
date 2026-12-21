/** Correction-rate KPI (§10.3): counts of Jev-decided rows the user changed. */
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { Transaction } from '../../src/models/Transaction.js';
import { correctionRate } from '../../src/services/metrics.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { manifest, sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser } from '../helpers/session.js';

useTestDb();

describe('correction rate', () => {
  it('is null with nothing decided, then counts real changes only', async () => {
    expect(await correctionRate()).toMatchObject({ decided: 0, corrected: 0, rate: null });

    const jev = scriptedJev({
      mappings: new Map(
        manifest.map((m) => [sampleHeaders(m.file).join('|'), m.mapping as Record<string, string>]),
      ),
    });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);
    const file = 'b-2026-12.csv';
    await request(ctx.app)
      .post('/api/v1/uploads')
      .set(s.headers)
      .attach('file', sample(file).buffer, { filename: file, contentType: 'text/csv' });
    await ctx.drain();

    const rows = await Transaction.find({ userId: s.userId }).lean();
    expect(rows.every((r) => r.jevCategory === r.category)).toBe(true);
    const [first, second] = rows;
    // A real correction, and a "correction" to the same category (not counted).
    await request(ctx.app)
      .patch(`/api/v1/transactions/${first?._id}`)
      .set(s.headers)
      .send({ category: first?.category === 'Travel' ? 'Health' : 'Travel' });
    await request(ctx.app)
      .patch(`/api/v1/transactions/${second?._id}`)
      .set(s.headers)
      .send({ category: second?.category });

    const kpi = await correctionRate();
    expect(kpi).toMatchObject({ decided: rows.length, corrected: 1 });
    expect(kpi.rate).toBeCloseTo(1 / rows.length, 4);
    expect(Object.keys(kpi).sort()).toEqual(['corrected', 'decided', 'rate', 'windowDays']);
  });
});
