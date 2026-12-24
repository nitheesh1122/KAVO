import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { me, mockFetch, renderAt, signedInHandler, signedOutHandler } from './helpers';

// Two pages that crash while rendering, one public and one inside the app shell.
vi.mock('../src/pages/HomePage', () => ({
  HomePage: () => {
    throw new Error('home exploded');
  },
}));
vi.mock('../src/pages/app/PrivacyPage', () => ({
  PrivacyPage: () => {
    throw new Error('privacy exploded');
  },
}));

beforeEach(() => {
  // React and the router log caught render errors; keep the output readable.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

describe('route error boundaries (FE-1)', () => {
  it('shows a recoverable page instead of a blank screen at the root', async () => {
    mockFetch(signedOutHandler);
    renderAt('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    // The raw error is never rendered.
    expect(screen.queryByText(/exploded/)).not.toBeInTheDocument();
  });

  it('keeps the app shell and navigation when one signed-in page fails', async () => {
    mockFetch(signedInHandler(me('2026-12-01T00:00:00.000Z')));
    renderAt('/app/privacy');
    expect(
      await screen.findByRole('heading', { name: 'Something went wrong' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the dashboard' })).toHaveAttribute(
      'href',
      '/app/dashboard',
    );
  });
});
