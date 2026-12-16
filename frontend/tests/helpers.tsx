import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';

import { routes } from '../src/app/routes';

export type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

export const json = (status: number, body?: unknown) =>
  body === undefined ? new Response(null, { status }) : Response.json(body, { status });

export const signedOutHandler: Handler = (url) =>
  url.endsWith('/auth/refresh')
    ? json(401, { error: { code: 'TOKEN_INVALID', message: 'Session expired — sign in again' } })
    : json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });

export const me = (
  completedAt: string | null = null,
  privacyNoticeVersion: number | null = null,
) => ({
  userId: 'u1',
  email: 'asha@example.com',
  prefs: { hideAmounts: false, privacyNoticeVersion },
  onboarding: { completedAt },
});

/** A server where the refresh cookie is valid and /auth/me returns `profile`. */
export const signedInHandler =
  (profile = me()): Handler =>
  (url) => {
    if (url.endsWith('/auth/refresh')) return json(200, { data: { accessToken: 'access-1' } });
    if (url.endsWith('/auth/me')) return json(200, { data: profile });
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };

/** Replaces global fetch; returns the recorded calls. */
export function mockFetch(handler: Handler) {
  const calls: { url: string; init: RequestInit }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = String(input);
      calls.push({ url, init });
      return Promise.resolve(handler(url, init));
    }),
  );
  return calls;
}

export function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...utils, router };
}
