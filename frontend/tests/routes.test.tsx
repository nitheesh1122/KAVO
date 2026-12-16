import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { me, mockFetch, renderAt, signedInHandler, signedOutHandler } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('public routes', () => {
  it('renders the home page at /', async () => {
    mockFetch(signedOutHandler);
    renderAt('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: /Understand your money/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Get started' })).toHaveAttribute('href', '/register');
  });

  it('renders the 404 page for unknown paths', async () => {
    mockFetch(signedOutHandler);
    renderAt('/no-such-page');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
  });
});

describe('session guards (§8.1)', () => {
  it('sends a signed-out visitor from the app to sign-in', async () => {
    mockFetch(signedOutHandler);
    const { router } = renderAt('/app/dashboard');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/login');
  });

  it('sends a session without completed onboarding to the welcome step', async () => {
    mockFetch(signedInHandler(me(null)));
    const { router } = renderAt('/app/dashboard');
    expect(await screen.findByRole('heading', { name: 'Welcome to Kavo' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/onboarding/welcome');
  });

  it('lets an onboarded session into the app and keeps it away from auth pages', async () => {
    mockFetch(signedInHandler(me('2026-12-01T00:00:00.000Z')));
    const { router } = renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app/dashboard');
  });

  it('shows the shared privacy wording on /app/privacy', async () => {
    mockFetch(signedInHandler(me('2026-12-01T00:00:00.000Z')));
    renderAt('/app/privacy');
    expect(await screen.findByRole('heading', { name: 'What is never sent' })).toBeInTheDocument();
    expect(screen.getByText(/Amounts, balances/)).toBeInTheDocument();
  });
});
