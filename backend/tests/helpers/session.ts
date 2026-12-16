import type { Express } from 'express';
import request from 'supertest';

import { CSRF_COOKIE } from '../../src/middleware/cookies.js';
import { getCookie } from './app.js';

export interface TestSession {
  userId: string;
  accessToken: string;
  csrf: string;
  /** Headers for an authenticated, CSRF-protected request. */
  headers: Record<string, string>;
}

let counter = 0;

/** Registers a fresh user and signs in through the real API. */
export async function signInNewUser(app: Express): Promise<TestSession> {
  const email = `user${++counter}-${Date.now()}@example.com`;
  const password = 'blue-river-42';
  const reg = await request(app).post('/api/v1/auth/register').send({ email, password });
  const login = await request(app).post('/api/v1/auth/login').send({ email, password });
  const csrf = getCookie(login, CSRF_COOKIE)?.value ?? '';
  const accessToken = (login.body as { data: { accessToken: string } }).data.accessToken;
  return {
    userId: (reg.body as { data: { userId: string } }).data.userId,
    accessToken,
    csrf,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'X-CSRF-Token': csrf,
      Cookie: `${CSRF_COOKIE}=${csrf}`,
    },
  };
}
