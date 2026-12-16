/**
 * Phase B privacy gate (§11 DoD, §12 "always blocking"): run the whole sample
 * corpus through the real upload pipeline against a scripted Jev, capture every
 * outbound request, and prove that no amount, balance or contact detail from
 * the files ever left the server.
 */
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { scriptedJev } from '../helpers/jev.js';
import { manifest, sample, sampleHeaders } from '../helpers/samples.js';
import { signInNewUser } from '../helpers/session.js';

useTestDb();

/** Every amount in a statement, in the textual forms a leak could take. */
function amountStrings(file: string): string[] {
  const { buffer } = sample(file);
  const text = buffer.toString(file.startsWith('c-') ? 'utf16le' : 'latin1');
  return [...new Set(text.match(/\d[\d,]*\.\d{2}/g) ?? [])].filter((s) => s.length >= 5);
}

describe('outbound payloads from the real pipeline', () => {
  it('never contain amounts, balances or contact details', async () => {
    const mappings = new Map(
      manifest.map((m) => [sampleHeaders(m.file).join('|'), m.mapping as Record<string, string>]),
    );
    const jev = scriptedJev({ mappings });
    const ctx = buildTestApp({ decisionLayer: jev.layer });
    const s = await signInNewUser(ctx.app);

    for (const { file } of manifest) {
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
    }

    expect(jev.requests.length).toBeGreaterThan(manifest.length);
    const leaks = new Set(manifest.flatMap((m) => amountStrings(m.file)));
    expect(leaks.size).toBeGreaterThan(100);

    for (const req of jev.requests) {
      expect(Object.keys(req.body).sort()).toEqual(['model', 'questions', 'state']);
      expect(findPrivacyViolations(req.body.state)).toEqual([]);
      const wire = JSON.stringify(req.body);
      for (const amount of leaks) expect(wire.includes(amount), `leaked ${amount}`).toBe(false);
      // Contact handles from descriptions are masked in D1 sample rows.
      if ('sampleRows' in (req.body.state as object)) {
        expect(wire).not.toMatch(/@okaxis|@ybl|@icici|9876543210/);
      }
    }
  });
});
