import type {
  ChangePasswordRequest,
  ForgotPasswordRequest,
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,
} from '@kavo/shared';
import type { Request, Response } from 'express';

import type { Env } from '../config/env.js';
import { AppError } from '../errors.js';
import {
  clearSessionCookies,
  CSRF_COOKIE,
  REFRESH_COOKIE,
  setCsrfCookie,
  setRefreshCookie,
} from '../middleware/cookies.js';
import { type AuthService, type IssuedRefresh, RefreshSupersededError } from '../services/auth.js';
import { issueCsrfToken, isValidCsrfToken } from '../services/tokens.js';
import { handle } from './http.js';

type AuthEnv = Pick<Env, 'NODE_ENV' | 'COOKIE_DOMAIN' | 'CSRF_SECRET'>;

function readCookie(req: Request, name: string): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function createAuthController(auth: AuthService, env: AuthEnv) {
  /** Sets the rotated refresh cookie and keeps (or mints) the CSRF cookie alongside it. */
  function setSessionCookies(
    req: Request,
    res: Response,
    refresh: IssuedRefresh,
    freshCsrf: boolean,
  ) {
    setRefreshCookie(res, env, refresh.token, refresh.expiresAt);
    const existing = readCookie(req, CSRF_COOKIE);
    const csrf =
      !freshCsrf && existing && isValidCsrfToken(env.CSRF_SECRET, existing)
        ? existing
        : issueCsrfToken(env.CSRF_SECRET);
    setCsrfCookie(res, env, csrf, refresh.expiresAt);
  }

  return {
    register: handle(async (req, res) => {
      const { email, password } = req.body as RegisterRequest;
      res.status(201).json({ data: await auth.register(email, password) });
    }),

    login: handle(async (req, res) => {
      const { email, password } = req.body as LoginRequest;
      const session = await auth.login(email, password, req.get('user-agent'), req.ip ?? '');
      setSessionCookies(req, res, session.refresh, true);
      res.json({ data: { accessToken: session.accessToken, hasUploads: session.hasUploads } });
    }),

    refresh: handle(async (req, res) => {
      const token = readCookie(req, REFRESH_COOKIE);
      if (!token) throw new AppError('TOKEN_INVALID', 401, 'Session expired — sign in again');
      try {
        const session = await auth.refresh(token, req.get('user-agent'));
        setSessionCookies(req, res, session.refresh, false);
        res.json({ data: { accessToken: session.accessToken } });
      } catch (err) {
        // A parallel refresh from another tab (AUTH-1) must not wipe the successor
        // cookie that the winning request has just set.
        if (!(err instanceof RefreshSupersededError)) clearSessionCookies(res, env);
        throw err;
      }
    }),

    logout: handle(async (req, res) => {
      await auth.logout(readCookie(req, REFRESH_COOKIE));
      clearSessionCookies(res, env);
      res.status(204).end();
    }),

    forgotPassword: handle(async (req, res) => {
      const { email } = req.body as ForgotPasswordRequest;
      await auth.forgotPassword(email);
      res.status(202).json({ data: { accepted: true } });
    }),

    resetPassword: handle(async (req, res) => {
      const { token, password } = req.body as ResetPasswordRequest;
      await auth.resetPassword(token, password);
      clearSessionCookies(res, env);
      res.status(204).end();
    }),

    changePassword: handle(async (req, res) => {
      const { currentPassword, newPassword } = req.body as ChangePasswordRequest;
      const session = await auth.changePassword(
        req.auth?.userId ?? '',
        currentPassword,
        newPassword,
        req.get('user-agent'),
      );
      setSessionCookies(req, res, session.refresh, false);
      res.json({ data: { accessToken: session.accessToken } });
    }),

    me: handle(async (req, res) => {
      res.json({ data: await auth.getMe(req.auth?.userId ?? '') });
    }),
  };
}
