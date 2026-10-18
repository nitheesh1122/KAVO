import { errorEnvelopeSchema } from '@kavo/shared';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../../src/app.js';
import { AppError, errorHandler } from '../../src/middleware/error.js';

describe('createApp', () => {
  it('answers unknown routes with the NOT_FOUND error envelope', async () => {
    const res = await request(createApp()).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(errorEnvelopeSchema.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('does not advertise the framework', async () => {
    const res = await request(createApp()).get('/');
    expect(res.headers['x-powered-by']).toBeUndefined();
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
