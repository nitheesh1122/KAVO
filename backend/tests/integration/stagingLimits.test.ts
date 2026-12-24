/**
 * UPL-2 (DECISIONS.md A26): parsed rows are staged in size-bounded chunks, so a
 * statement whose rows would exceed MongoDB's 16 MB document limit as one
 * document still uploads.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { splitStagingRows, UploadStaging } from '../../src/models/UploadStaging.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { signInNewUser } from '../helpers/session.js';

useTestDb();

describe('splitStagingRows', () => {
  it('keeps every row, in order, in chunks under the byte budget', () => {
    const rows = Array.from({ length: 1000 }, (_, i) => ({ line: i + 2, cells: ['x'.repeat(50)] }));
    const chunks = splitStagingRows(rows, 10_000);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat()).toEqual(rows);
  });

  it('never produces an empty chunk, even for a single oversized row', () => {
    const chunks = splitStagingRows([{ cells: ['x'.repeat(1000)] }], 10);
    expect(chunks).toEqual([[{ cells: ['x'.repeat(1000)] }]]);
  });
});

describe('large statements', () => {
  it('stages a wide file whose rows would not fit in one document', async () => {
    const ctx = buildTestApp();
    const s = await signInNewUser(ctx.app);
    const columns = 64;
    const header = Array.from({ length: columns }, (_, i) => `c${i + 1}`).join(',');
    const row = Array.from({ length: columns }, () => 'a').join(',');
    // ~39k rows × 64 cells: under the 5 MB upload cap, but over 16 MB as one BSON document.
    const csv = `${header}\n${`${row}\n`.repeat(39_000)}`;
    expect(Buffer.byteLength(csv)).toBeLessThan(5 * 1024 * 1024);

    const res = await request(ctx.app)
      .post('/api/v1/uploads')
      .set(s.headers)
      .attach('file', Buffer.from(csv), { filename: 'wide.csv', contentType: 'text/csv' });
    expect(res.status).toBe(202);
    await ctx.drain();

    const id = res.body.data.batchId as string;
    // No Jev key: the batch waits for the user's mapping, with its rows staged.
    const chunks = await UploadStaging.find({ batchId: id }).sort({ chunk: 1 }).lean();
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.reduce((n, c) => n + c.rows.length, 0)).toBe(39_000);

    const view = await request(ctx.app).get(`/api/v1/uploads/${id}`).set(s.headers);
    expect(view.body.data.status).toBe('needs_confirmation');
    expect(view.body.data.preview).toHaveLength(5);
  });
});
