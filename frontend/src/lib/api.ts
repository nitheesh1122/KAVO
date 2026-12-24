import { type ErrorCode, errorEnvelopeSchema } from '@kavo/shared';

/** Same-origin `/api/v1` by default (Vite proxy in dev); absolute URL in production. */
const BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? '/api/v1';
const CSRF_COOKIE = 'kavo_csrf';

/**
 * The access JWT lives only in this module's memory (§9.3) — never in
 * localStorage, sessionStorage or a readable cookie. A reload starts empty and
 * the session is restored through the httpOnly refresh cookie.
 */
let accessToken: string | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function hasAccessToken(): boolean {
  return accessToken !== null;
}

export interface FieldError {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Per-field validation messages from a VALIDATION_FAILED response. */
  get fields(): FieldError[] {
    const fields = (this.details as { fields?: unknown } | undefined)?.fields;
    return Array.isArray(fields) ? (fields as FieldError[]) : [];
  }
}

function readCookie(name: string): string | undefined {
  for (const part of document.cookie.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

async function toApiError(res: Response): Promise<ApiError> {
  const parsed = errorEnvelopeSchema.safeParse(await res.json().catch(() => null));
  if (parsed.success) {
    const { code, message, details } = parsed.data.error;
    return new ApiError(res.status, code, message, details);
  }
  return new ApiError(res.status, 'INTERNAL', 'Something went wrong — please try again');
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Retry once after a silent refresh when the access token has expired. */
  retryOnAuth?: boolean;
}

async function send(path: string, { method = 'GET', body }: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const isForm = body instanceof FormData;
  // A FormData body sets its own multipart boundary header.
  if (body !== undefined && !isForm) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (method !== 'GET') {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers['x-csrf-token'] = csrf;
  }
  try {
    return await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      credentials: 'include',
      ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'INTERNAL', 'Could not reach Kavo — check your connection');
  }
}

let refreshing: Promise<boolean> | null = null;

/** Web Locks name shared by every tab of this origin. */
const REFRESH_LOCK = 'kavo-refresh';

/**
 * Runs `fn` while holding a cross-tab lock where the browser supports Web
 * Locks, so two tabs never present the same refresh cookie at once. Without
 * the API (older browsers, jsdom) it runs `fn` directly.
 */
function withRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  if (!locks || typeof locks.request !== 'function') return fn();
  return locks.request(REFRESH_LOCK, fn) as Promise<T>;
}

async function attemptRefresh(): Promise<Response> {
  const res = await send('/auth/refresh', { method: 'POST' });
  // A refresh that lost a race with another tab is answered 401 with the
  // cookies left in place (§9.3 grace window, decision A26): the browser now
  // holds the winner's rotated cookie, so one retry picks the session up.
  if (res.status === 401) return send('/auth/refresh', { method: 'POST' });
  return res;
}

/**
 * Exchanges the refresh cookie for a new access token. Concurrent callers in
 * this tab share one request, and tabs are serialised through a Web Lock:
 * refresh tokens rotate, and a stale parallel use is rejected by the server.
 */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      const res = await withRefreshLock(attemptRefresh);
      if (!res.ok) {
        setAccessToken(null);
        return false;
      }
      const { data } = (await res.json()) as { data: { accessToken: string } };
      setAccessToken(data.accessToken);
      return true;
    } catch {
      setAccessToken(null);
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export interface Envelope<T, M = Record<string, unknown>> {
  data: T;
  meta?: M;
}

/** Calls the API and returns the whole `{ data, meta? }` envelope (for paged lists). */
export async function apiEnvelope<T, M = Record<string, unknown>>(
  path: string,
  options: RequestOptions = {},
): Promise<Envelope<T, M>> {
  const res = await send(path, options);

  if (res.status === 401 && options.retryOnAuth !== false && accessToken !== null) {
    const err = await toApiError(res);
    if (err.code === 'AUTH_REQUIRED' && (await refreshSession())) {
      return apiEnvelope<T, M>(path, { ...options, retryOnAuth: false });
    }
    throw err;
  }
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return { data: undefined as T };

  const body = (await res.json().catch(() => null)) as Envelope<T, M> | null;
  return body ?? { data: undefined as T };
}

/** Calls the API and unwraps `{ data }`; throws `ApiError` with the server's code. */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return (await apiEnvelope<T>(path, options)).data;
}
