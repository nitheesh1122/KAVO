/**
 * Phase E security pass (§9.2, §10.3): log-redaction audit over the source,
 * security headers, CORS, body limits and query-injection attempts.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { REDACTED_KEYS } from '../../src/config/logger.js';
import { buildTestApp } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';
import { signInNewUser } from '../helpers/session.js';

useTestDb();

function* sourceFiles(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* sourceFiles(full);
    else if (full.endsWith('.ts')) yield full;
  }
}

describe('log-redaction audit', () => {
  it('no log call in the source passes a field that must never be logged', () => {
    const src = new URL('../../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
    // A logger call whose first argument is an object literal: capture that literal.
    const call = /logger\.(?:trace|debug|info|warn|error|fatal)\(\s*\{([^}]*)\}/g;
    const findings: string[] = [];
    for (const file of sourceFiles(src)) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(call)) {
        const keys = [...(match[1] ?? '').matchAll(/(\w+)\s*(?::|,|$)/g)].map((m) => m[1]);
        for (const key of keys) {
          if ((REDACTED_KEYS as readonly string[]).includes(key ?? '')) {
            findings.push(`${file}: logs "${key}"`);
          }
        }
      }
    }
    expect(findings).toEqual([]);
  });
});

describe('HTTP hardening', () => {
  it('sends the security headers and no framework banner', async () => {
    const ctx = buildTestApp();
    const res = await request(ctx.app).get('/api/v1/healthz');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('allows the app origin with credentials and nothing else', async () => {
    const ctx = buildTestApp();
    const ok = await request(ctx.app).get('/api/v1/healthz').set('Origin', ctx.env.CORS_ORIGIN);
    expect(ok.headers['access-control-allow-origin']).toBe(ctx.env.CORS_ORIGIN);
    expect(ok.headers['access-control-allow-credentials']).toBe('true');
    const evil = await request(ctx.app)
      .get('/api/v1/healthz')
      .set('Origin', 'https://evil.example');
    // The header always names the app's own origin, so browsers refuse any other site.
    expect(evil.headers['access-control-allow-origin']).not.toBe('https://evil.example');
    expect(evil.headers['access-control-allow-origin']).toBe(ctx.env.CORS_ORIGIN);
  });

  it('rejects oversized JSON bodies', async () => {
    const ctx = buildTestApp();
    const res = await request(ctx.app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(200_000) }));
    expect(res.status).toBe(413);
  });

  it('never lets query operators through bodies or filters', async () => {
    const ctx = buildTestApp();
    const login = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ email: { $gt: '' }, password: { $gt: '' } });
    expect(login.status).toBe(400);

    const s = await signInNewUser(ctx.app);
    for (const query of ['category[$ne]=Other', 'kind[$gt]=', 'q[$regex]=.*', 'cursor[$gt]=a']) {
      const res = await request(ctx.app).get(`/api/v1/transactions?${query}`).set(s.headers);
      expect(res.status, query).toBe(400);
    }
    const patch = await request(ctx.app)
      .patch('/api/v1/me/prefs')
      .set(s.headers)
      .send({ hideAmounts: { $set: true } });
    expect(patch.status).toBe(400);
  });
});
