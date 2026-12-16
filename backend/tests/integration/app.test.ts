import { errorEnvelopeSchema } from '@kavo/shared';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { AppError, errorHandler } from '../../src/middleware/error.js';
import { buildTestApp } from '../helpers/app.js';

describe('createApp', () => {
  const { app } = buildTestApp();

  it('answers unknown routes with the NOT_FOUND error envelope', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(errorEnvelopeSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('does not advertise the framework and sets security headers', async () => {
    const res = await request(app).get('/');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('assigns a request id', async () => {
    const res = await request(app).get('/api/v1/healthz');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('allows the configured SPA origin with credentials, and no other', async () => {
    const ok = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(ok.headers['access-control-allow-credentials']).toBe('true');

    const evil = await request(app)
      .options('/api/v1/auth/login')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    // The static origin is always echoed; the browser rejects it for any other origin.
    expect(evil.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });

  it('rejects malformed JSON with VALIDATION_FAILED, not INTERNAL', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('content-type', 'application/json')
      .send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
  });
});

describe('errorHandler', () => {
  const appThrowing = (err: unknown) => {
    const app = express();
    app.get('/boom', () => {
      throw err;
    });
    app.use(errorHandler);
    return app;
  };

  it('serialises AppError with its code, status and details', async () => {
    const res = await request(
      appThrowing(new AppError('VALIDATION_FAILED', 400, 'Bad input', { field: 'email' })),
    ).get('/boom');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      error: { code: 'VALIDATION_FAILED', message: 'Bad input', details: { field: 'email' } },
    });
  });

  it('hides internals of unexpected errors behind INTERNAL', async () => {
    const res = await request(appThrowing(new Error('db password is hunter2'))).get('/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL', message: 'Internal server error' } });
  });
});
