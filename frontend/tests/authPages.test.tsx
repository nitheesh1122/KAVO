import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { json, me, mockFetch, renderAt, signedOutHandler } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
  window.location.hash = '';
});

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('login page', () => {
  it('validates fields before calling the API', async () => {
    const calls = mockFetch(signedOutHandler);
    renderAt('/login');
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('Enter your email address')).toBeInTheDocument();
    expect(screen.getByText('Enter your password')).toBeInTheDocument();
    expect(calls.some((c) => c.url.endsWith('/auth/login'))).toBe(false);
  });

  it('shows the generic credentials error from the server', async () => {
    mockFetch((url, init) => {
      if (url.endsWith('/auth/login')) {
        return json(401, {
          error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect' },
        });
      }
      return signedOutHandler(url, init);
    });
    renderAt('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    type('Email', 'asha@example.com');
    type('Password', 'wrong-pass-1');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect');
  });

  it('signs in and routes a user without uploads to onboarding', async () => {
    let signedIn = false;
    mockFetch((url, init) => {
      if (url.endsWith('/auth/login')) {
        signedIn = true;
        return json(200, { data: { accessToken: 'access-1', hasUploads: false } });
      }
      if (url.endsWith('/auth/me') && signedIn) return json(200, { data: me(null) });
      return signedOutHandler(url, init);
    });
    const { router } = renderAt('/login');
    await screen.findByRole('heading', { name: 'Sign in' });
    type('Email', 'asha@example.com');
    type('Password', 'blue-river-42');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/onboarding/welcome'));
  });
});

describe('register page', () => {
  it('applies the shared password policy inline', async () => {
    mockFetch(signedOutHandler);
    renderAt('/register');
    await screen.findByRole('heading', { name: 'Create your account' });
    type('Email', 'asha@example.com');
    type('Password', 'abcdefghij');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Include at least one digit')).toBeInTheDocument();
  });
});

describe('reset password page', () => {
  it('explains an incomplete link instead of showing the form', async () => {
    mockFetch(signedOutHandler);
    renderAt('/reset-password');
    expect(await screen.findByRole('alert')).toHaveTextContent('This reset link is incomplete');
  });

  it('reads the token from the fragment and returns to sign-in on success', async () => {
    const calls = mockFetch((url, init) =>
      url.endsWith('/auth/reset-password') ? json(204) : signedOutHandler(url, init),
    );
    const { router } = renderAt('/reset-password#token=tok-123');
    await screen.findByRole('heading', { name: 'Choose a new password' });
    type('New password', 'green-hill-77');
    type('Confirm new password', 'green-hill-77');
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    const reset = calls.find((c) => c.url.endsWith('/auth/reset-password'));
    expect(JSON.parse(String(reset?.init.body))).toEqual({
      token: 'tok-123',
      password: 'green-hill-77',
    });
    expect(await screen.findByText(/Password updated/)).toBeInTheDocument();
  });
});
