import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { setCsrfCookie, setRefreshCookie } from '../../src/middleware/cookies.js';
import { getCookie } from '../helpers/app.js';

const appSetting = (env: { NODE_ENV: 'production' | 'development'; COOKIE_DOMAIN?: string }) => {
  const app = express();
  app.get('/', (_req, res) => {
    const expires = new Date(Date.now() + 60_000);
    setRefreshCookie(res, env, 'refresh-value', expires);
    setCsrfCookie(res, env, 'csrf-value', expires);
    res.end();
  });
  return app;
};

describe('session cookies (§9.3)', () => {
  it('are Secure and scoped to COOKIE_DOMAIN in production', async () => {
    const res = await request(
      appSetting({ NODE_ENV: 'production', COOKIE_DOMAIN: 'kavo.example' }),
    ).get('/');
    const refresh = getCookie(res, 'kavo_rt');
    const csrf = getCookie(res, 'kavo_csrf');

    expect(refresh?.attributes).toMatchObject({
      secure: true,
      httponly: true,
      samesite: 'Lax',
      path: '/api/v1/auth',
      domain: 'kavo.example',
    });
    expect(csrf?.attributes).toMatchObject({ secure: true, path: '/', domain: 'kavo.example' });
    expect(csrf?.attributes.httponly).toBeUndefined();
  });

  it('omit Secure and Domain for local development', async () => {
    const res = await request(
      appSetting({ NODE_ENV: 'development', COOKIE_DOMAIN: 'localhost' }),
    ).get('/');
    const refresh = getCookie(res, 'kavo_rt');
    expect(refresh?.attributes.secure).toBeUndefined();
    expect(refresh?.attributes.domain).toBeUndefined();
  });
});
