import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, apiRequest, refreshSession, setAccessToken } from '../src/lib/api';
import { json, mockFetch } from './helpers';

const headersOf = (call: { init: RequestInit } | undefined) => {
  if (!call) throw new Error('expected a recorded fetch call');
  return call.init.headers as Record<string, string>;
};

beforeEach(() => {
  document.cookie = 'kavo_csrf=csrf-123; path=/';
});

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
  document.cookie = 'kavo_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
});

describe('apiRequest', () => {
  it('sends cookies, the bearer token and — on mutations only — the CSRF header', async () => {
    const calls = mockFetch(() => json(200, { data: { ok: true } }));
    setAccessToken('access-1');

    await apiRequest('/thing');
    await apiRequest('/thing', { method: 'POST', body: { a: 1 } });

    expect(calls[0]?.init.credentials).toBe('include');
    expect(headersOf(calls[0]).authorization).toBe('Bearer access-1');
    expect(headersOf(calls[0])['x-csrf-token']).toBeUndefined();
    expect(headersOf(calls[1])['x-csrf-token']).toBe('csrf-123');
  });

  it('refreshes once on AUTH_REQUIRED and retries with the new token', async () => {
    let meCalls = 0;
    const calls = mockFetch((url) => {
      if (url.endsWith('/auth/refresh')) return json(200, { data: { accessToken: 'access-2' } });
      meCalls += 1;
      return meCalls === 1
        ? json(401, { error: { code: 'AUTH_REQUIRED', message: 'Sign in to continue' } })
        : json(200, { data: { ok: true } });
    });
    setAccessToken('expired');

    await expect(apiRequest('/auth/me')).resolves.toEqual({ ok: true });
    expect(headersOf(calls.at(-1)).authorization).toBe('Bearer access-2');
  });

  it('shares a single refresh between concurrent callers (rotation safety)', async () => {
    const calls = mockFetch(() => json(200, { data: { accessToken: 'a' } }));
    await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(calls.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(1);
  });

  it('retries a refresh once when another tab won the race (AUTH-1)', async () => {
    let refreshCalls = 0;
    mockFetch(() => {
      refreshCalls += 1;
      return refreshCalls === 1
        ? json(401, { error: { code: 'TOKEN_INVALID', message: 'Session expired' } })
        : json(200, { data: { accessToken: 'winner-token' } });
    });
    await expect(refreshSession()).resolves.toBe(true);
    expect(refreshCalls).toBe(2);
  });

  it('gives up after the single retry when the session is really gone', async () => {
    const calls = mockFetch(() =>
      json(401, { error: { code: 'TOKEN_INVALID', message: 'Session expired' } }),
    );
    await expect(refreshSession()).resolves.toBe(false);
    expect(calls.filter((c) => c.url.endsWith('/auth/refresh'))).toHaveLength(2);
  });

  it('holds a cross-tab Web Lock around the refresh where supported (AUTH-1)', async () => {
    const held: string[] = [];
    vi.stubGlobal('navigator', {
      ...navigator,
      locks: {
        request: async (name: string, fn: () => Promise<unknown>) => {
          held.push(name);
          return fn();
        },
      },
    });
    mockFetch(() => json(200, { data: { accessToken: 'a' } }));
    await expect(refreshSession()).resolves.toBe(true);
    expect(held).toEqual(['kavo-refresh']);
  });

  it('surfaces the server error code and field messages', async () => {
    mockFetch(() =>
      json(400, {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Check the highlighted fields',
          details: { fields: [{ path: 'email', message: 'Enter a valid email address' }] },
        },
      }),
    );
    const err = await apiRequest('/auth/register', { method: 'POST', body: {} }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('VALIDATION_FAILED');
    expect((err as ApiError).fields).toEqual([
      { path: 'email', message: 'Enter a valid email address' },
    ]);
  });

  it('never writes the access token to web storage (§9.3)', async () => {
    mockFetch(() => json(200, { data: { accessToken: 'secret-access' } }));
    await refreshSession();
    await apiRequest('/x');

    const stored = [
      ...Object.values({ ...localStorage }),
      ...Object.values({ ...sessionStorage }),
      document.cookie,
    ].join(' ');
    expect(stored).not.toContain('secret-access');
  });
});
