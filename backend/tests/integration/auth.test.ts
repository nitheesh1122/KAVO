import {
  errorEnvelopeSchema,
  loginResponseSchema,
  meResponseSchema,
  PRIVACY_NOTICE,
  successEnvelopeSchema,
} from '@kavo/shared';
import { SignJWT } from 'jose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';

import { CSRF_COOKIE, REFRESH_COOKIE } from '../../src/middleware/cookies.js';
import { EmailToken } from '../../src/models/EmailToken.js';
import { RefreshToken } from '../../src/models/RefreshToken.js';
import { UploadBatch } from '../../src/models/UploadBatch.js';
import { User } from '../../src/models/User.js';
import { sha256 } from '../../src/services/tokens.js';
import { REFRESH_REUSE_GRACE_MS } from '../../src/services/auth.js';
import { buildTestApp, getCookie } from '../helpers/app.js';
import { useTestDb } from '../helpers/db.js';

useTestDb();

const EMAIL = 'asha@example.com';
const PASSWORD = 'blue-river-42';
const NEW_PASSWORD = 'green-hill-77';

let ctx: ReturnType<typeof buildTestApp>;
beforeEach(() => {
  ctx = buildTestApp();
});

const api = () => request(ctx.app);
const code = (body: unknown) => errorEnvelopeSchema.parse(body).error.code;

async function register(email = EMAIL, password = PASSWORD) {
  return api().post('/api/v1/auth/register').send({ email, password });
}

/** Registers + logs in; returns the access token and the session cookies. */
async function signIn(email = EMAIL, password = PASSWORD) {
  await register(email, password);
  const res = await api().post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  const refresh = getCookie(res, REFRESH_COOKIE)?.value ?? '';
  const csrf = getCookie(res, CSRF_COOKIE)?.value ?? '';
  return {
    accessToken: loginResponseSchema.parse(res.body.data).accessToken,
    refresh,
    csrf,
    cookieHeader: `${REFRESH_COOKIE}=${refresh}; ${CSRF_COOKIE}=${csrf}`,
  };
}

const refreshWith = (refresh: string) =>
  api().post('/api/v1/auth/refresh').set('Cookie', `${REFRESH_COOKIE}=${refresh}`);

describe('POST /auth/register', () => {
  it('creates a user with a bcrypt hash and returns 201 {userId}', async () => {
    const res = await register('  Asha@Example.com ');

    expect(res.status).toBe(201);
    const user = await User.findById(res.body.data.userId);
    expect(user?.email).toBe(EMAIL);
    expect(user?.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(user?.passwordHash).not.toContain(PASSWORD);
  });

  it('rejects a duplicate email case-insensitively with EMAIL_TAKEN', async () => {
    await register();
    const res = await register('ASHA@example.com');
    expect(res.status).toBe(409);
    expect(code(res.body)).toBe('EMAIL_TAKEN');
  });

  it('returns specific field errors for a weak password', async () => {
    const res = await register(EMAIL, 'password');
    expect(res.status).toBe(400);
    expect(code(res.body)).toBe('VALIDATION_FAILED');
    const messages = (res.body.error.details.fields as { path: string; message: string }[]).map(
      (f) => f.message,
    );
    expect(messages).toContain('Include at least one digit');
  });

  it('ignores unknown and operator-shaped keys', async () => {
    const res = await api()
      .post('/api/v1/auth/register')
      .send({ email: EMAIL, password: PASSWORD, passwordHash: 'x', prefs: { $set: {} } });
    expect(res.status).toBe(201);
    const user = await User.findById(res.body.data.userId);
    expect(user?.passwordHash).not.toBe('x');
  });

  it('does not require a CSRF token', async () => {
    expect((await register()).status).toBe(201);
  });
});

describe('POST /auth/login', () => {
  it('returns an access token, hasUploads=false and both session cookies', async () => {
    await register();
    const res = await api().post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD });

    expect(res.status).toBe(200);
    expect(loginResponseSchema.parse(res.body.data).hasUploads).toBe(false);

    const refresh = getCookie(res, REFRESH_COOKIE);
    expect(refresh?.attributes.httponly).toBe(true);
    expect(refresh?.attributes.path).toBe('/api/v1/auth');
    expect(refresh?.attributes.samesite).toBe('Lax');

    const csrf = getCookie(res, CSRF_COOKIE);
    expect(csrf?.attributes.httponly).toBeUndefined();
    expect(csrf?.attributes.path).toBe('/');
  });

  it('stores only a keyed hash of the refresh token', async () => {
    const { refresh } = await signIn();
    const stored = await RefreshToken.find().lean();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.tokenHash).not.toBe(refresh);
    expect(await RefreshToken.findOne({ tokenHash: refresh })).toBeNull();
  });

  it('reports hasUploads=true once the user has an upload batch', async () => {
    const { body } = await register();
    await UploadBatch.create({ userId: body.data.userId, filename: 'a.csv', fileSize: 10 });
    const res = await api().post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD });
    expect(res.body.data.hasUploads).toBe(true);
  });

  it('gives the same generic error for a wrong password and an unknown email', async () => {
    await register();
    const wrong = await api()
      .post('/api/v1/auth/login')
      .send({ email: EMAIL, password: 'nope-1234' });
    const unknown = await api()
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD });

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(code(wrong.body)).toBe('INVALID_CREDENTIALS');
  });

  it('rate-limits login to 10 per minute per IP', async () => {
    const attempts = [];
    for (let i = 0; i < 11; i++) {
      attempts.push(
        // A different email each time, so only the per-IP limit applies (not the per-account backoff).
        await api()
          .post('/api/v1/auth/login')
          .send({ email: `ip-${i}@example.com`, password: 'wrong-123' }),
      );
    }
    expect(attempts.slice(0, 10).every((r) => r.status === 401)).toBe(true);
    expect(attempts[10]?.status).toBe(429);
    expect(code(attempts[10]?.body)).toBe('RATE_LIMITED');
  }, 60_000);
});

describe('GET /auth/me', () => {
  it('returns the profile for a valid access token', async () => {
    const { accessToken } = await signIn();
    const res = await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    const me = successEnvelopeSchema(meResponseSchema).parse(res.body).data;
    expect(me).toMatchObject({
      email: EMAIL,
      prefs: { hideAmounts: false, privacyNoticeVersion: null },
      onboarding: { completedAt: null },
    });
    expect(me).not.toHaveProperty('passwordHash');
  });

  it('rejects a missing, malformed, forged or expired token with AUTH_REQUIRED', async () => {
    const { accessToken } = await signIn();
    const forged = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('000000000000000000000000')
      .setIssuer('kavo')
      .setAudience('kavo-api')
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode('some-other-secret-0123456789abcdef01234'));
    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('000000000000000000000000')
      .setIssuer('kavo')
      .setAudience('kavo-api')
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(new TextEncoder().encode(ctx.env.JWT_ACCESS_SECRET));

    for (const header of [
      undefined,
      'Bearer',
      `Basic ${accessToken}`,
      `Bearer ${accessToken}x`,
      `Bearer ${forged}`,
      `Bearer ${expired}`,
    ]) {
      const req = api().get('/api/v1/auth/me');
      const res = await (header ? req.set('Authorization', header) : req);
      expect(res.status, String(header)).toBe(401);
      expect(code(res.body)).toBe('AUTH_REQUIRED');
    }
  });

  it('does not accept the refresh token as an access token', async () => {
    const { refresh } = await signIn();
    const res = await api().get('/api/v1/auth/me').set('Authorization', `Bearer ${refresh}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /auth/refresh', () => {
  it('rotates the refresh token and issues a new access token', async () => {
    const { refresh, accessToken } = await signIn();
    const res = await refreshWith(refresh);

    expect(res.status).toBe(200);
    expect(typeof res.body.data.accessToken).toBe('string');
    expect(res.body.data.accessToken).not.toBe(accessToken);
    const rotated = getCookie(res, REFRESH_COOKIE)?.value;
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(refresh);
    expect((await refreshWith(rotated ?? '')).status).toBe(200);
  });

  it('treats reuse of a rotated token as theft and revokes the whole family', async () => {
    const { refresh } = await signIn();
    const first = await refreshWith(refresh);
    const rotated = getCookie(first, REFRESH_COOKIE)?.value ?? '';
    // Outside the parallel-tab grace window (AUTH-1), reuse is theft.
    await RefreshToken.updateMany(
      { rotatedAt: { $ne: null } },
      { $set: { rotatedAt: new Date(Date.now() - REFRESH_REUSE_GRACE_MS - 1000) } },
    );

    const replay = await refreshWith(refresh);
    expect(replay.status).toBe(401);
    expect(code(replay.body)).toBe('TOKEN_INVALID');
    expect(getCookie(replay, REFRESH_COOKIE)?.value).toBe('');

    // The legitimate successor is now dead too.
    expect((await refreshWith(rotated)).status).toBe(401);
    expect(await RefreshToken.countDocuments({ revokedAt: null })).toBe(0);
  });

  it('lets only one of two concurrent uses of the same token succeed', async () => {
    const { refresh } = await signIn();
    const results = await Promise.all([refreshWith(refresh), refreshWith(refresh)]);
    expect(results.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
  });

  it('keeps the session when a second tab refreshes with the token just rotated (AUTH-1)', async () => {
    const { refresh } = await signIn();
    const winner = await refreshWith(refresh);
    expect(winner.status).toBe(200);
    const successor = getCookie(winner, REFRESH_COOKIE)?.value ?? '';

    // The slower tab arrives with the old cookie a moment later.
    const loser = await refreshWith(refresh);
    expect(loser.status).toBe(401);
    expect(code(loser.body)).toBe('TOKEN_INVALID');
    // Its response leaves the browser's (new) cookie alone…
    expect(getCookie(loser, REFRESH_COOKIE)).toBeUndefined();
    // …and the family is intact, so the tab's retry with that cookie succeeds.
    expect((await refreshWith(successor)).status).toBe(200);
  });

  it('survives two truly simultaneous refreshes without revoking the family', async () => {
    const { refresh } = await signIn();
    const results = await Promise.all([refreshWith(refresh), refreshWith(refresh)]);
    const ok = results.find((r) => r.status === 200);
    if (!ok) throw new Error('neither parallel refresh succeeded');
    const successor = getCookie(ok, REFRESH_COOKIE)?.value ?? '';
    expect((await refreshWith(successor)).status).toBe(200);
  });

  it('rejects a missing, unknown or expired token', async () => {
    expect((await api().post('/api/v1/auth/refresh')).status).toBe(401);
    expect((await refreshWith('not-a-real-token')).status).toBe(401);

    const { refresh } = await signIn();
    await RefreshToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await refreshWith(refresh)).status).toBe(401);
  });

  it('keeps an existing valid CSRF cookie across rotation', async () => {
    const { refresh, csrf } = await signIn();
    const res = await api()
      .post('/api/v1/auth/refresh')
      .set('Cookie', `${REFRESH_COOKIE}=${refresh}; ${CSRF_COOKIE}=${csrf}`);
    expect(getCookie(res, CSRF_COOKIE)?.value).toBe(csrf);
  });

  it('is isolated per session: one family is unaffected by another being revoked', async () => {
    const a = await signIn();
    const b = await api().post('/api/v1/auth/login').send({ email: EMAIL, password: PASSWORD });
    const bRefresh = getCookie(b, REFRESH_COOKIE)?.value ?? '';

    await refreshWith(a.refresh);
    await refreshWith(a.refresh); // reuse → family A revoked
    expect((await refreshWith(bRefresh)).status).toBe(200);
  });
});

describe('POST /auth/logout and CSRF', () => {
  it('requires the CSRF double-submit token', async () => {
    const s = await signIn();

    const none = await api().post('/api/v1/auth/logout').set('Cookie', s.cookieHeader);
    expect(none.status).toBe(403);
    expect(code(none.body)).toBe('CSRF_FAILED');

    const mismatch = await api()
      .post('/api/v1/auth/logout')
      .set('Cookie', s.cookieHeader)
      .set('X-CSRF-Token', `${s.csrf}x`);
    expect(mismatch.status).toBe(403);
  });

  it('rejects an attacker-chosen token even when cookie and header match', async () => {
    const s = await signIn();
    const forged = 'attacker-nonce.attacker-signature';
    const res = await api()
      .post('/api/v1/auth/logout')
      .set('Cookie', `${REFRESH_COOKIE}=${s.refresh}; ${CSRF_COOKIE}=${forged}`)
      .set('X-CSRF-Token', forged);
    expect(res.status).toBe(403);
  });

  it('revokes the session family and clears cookies', async () => {
    const s = await signIn();
    const res = await api()
      .post('/api/v1/auth/logout')
      .set('Cookie', s.cookieHeader)
      .set('X-CSRF-Token', s.csrf);

    expect(res.status).toBe(204);
    expect(getCookie(res, REFRESH_COOKIE)?.value).toBe('');
    expect((await refreshWith(s.refresh)).status).toBe(401);
  });

  it('applies CSRF to unknown mutating routes too', async () => {
    const res = await api().post('/api/v1/anything');
    expect(res.status).toBe(403);
  });
});

describe('password reset', () => {
  // The reset email is sent in the background (SEC-6); wait for it first.
  const forgot = async (email = EMAIL) => {
    const res = await api().post('/api/v1/auth/forgot-password').send({ email });
    await ctx.settle();
    return res;
  };
  const resetToken = () => {
    const text = ctx.mailer.outbox.at(-1)?.text ?? '';
    return /#token=([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? '';
  };

  it('answers 202 for known and unknown emails alike, mailing only real users', async () => {
    await register();
    const known = await forgot();
    const unknown = await forgot('nobody@example.com');

    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
    expect(ctx.mailer.outbox).toHaveLength(1);
    expect(ctx.mailer.outbox[0]?.to).toBe(EMAIL);
  });

  it('puts the token in the URL fragment and stores only its hash', async () => {
    await register();
    await forgot();
    const token = resetToken();

    expect(ctx.mailer.outbox[0]?.text).toContain(`http://localhost:5173/reset-password#token=`);
    const stored = await EmailToken.findOne().lean();
    expect(stored?.tokenHash).toBe(sha256(token));
    expect(stored?.tokenHash).not.toBe(token);
  });

  it('sets the new password, revokes every session and is single-use', async () => {
    const s = await signIn();
    await forgot();
    const token = resetToken();

    const res = await api()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: NEW_PASSWORD });
    expect(res.status).toBe(204);

    expect((await refreshWith(s.refresh)).status).toBe(401);
    const oldLogin = await api()
      .post('/api/v1/auth/login')
      .send({ email: EMAIL, password: PASSWORD });
    expect(oldLogin.status).toBe(401);
    const newLogin = await api()
      .post('/api/v1/auth/login')
      .send({ email: EMAIL, password: NEW_PASSWORD });
    expect(newLogin.status).toBe(200);

    const again = await api()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'third-pass-99' });
    expect(again.status).toBe(400);
    expect(code(again.body)).toBe('TOKEN_INVALID');
  });

  it('rejects an expired token', async () => {
    await register();
    await forgot();
    await EmailToken.updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const res = await api()
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken(), password: NEW_PASSWORD });
    expect(res.status).toBe(400);
    expect(code(res.body)).toBe('TOKEN_INVALID');
  });

  it('invalidates an earlier link when a new one is requested', async () => {
    await register();
    await forgot();
    const first = resetToken();
    await forgot();

    const res = await api()
      .post('/api/v1/auth/reset-password')
      .send({ token: first, password: NEW_PASSWORD });
    expect(res.status).toBe(400);
  });

  it('applies the password policy to the new password', async () => {
    await register();
    await forgot();
    const res = await api()
      .post('/api/v1/auth/reset-password')
      .send({ token: resetToken(), password: 'short' });
    expect(res.status).toBe(400);
    expect(code(res.body)).toBe('VALIDATION_FAILED');
  });
});

describe('GET /me/privacy', () => {
  it('requires authentication', async () => {
    expect((await api().get('/api/v1/me/privacy')).status).toBe(401);
  });

  it('returns exactly the shared privacy notice', async () => {
    const { accessToken } = await signIn();
    const res = await api().get('/api/v1/me/privacy').set('Authorization', `Bearer ${accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(PRIVACY_NOTICE);
  });
});

describe('GET /healthz', () => {
  it('reports db and Jev breaker state', async () => {
    const res = await api().get('/api/v1/healthz');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ ok: true, db: 'up', jevBreaker: 'unconfigured' });
  });
});
