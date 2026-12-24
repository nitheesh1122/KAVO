import { PRIVACY_NOTICE } from '@kavo/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { type Handler, json, me, mockFetch, renderAt } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

function fakeServer(options: { wrongPassword?: boolean } = {}) {
  const state = { hideAmounts: false, deleted: false };
  const handler: Handler = (url, init) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^.*\/api\/v1/, '');
    if (path === '/auth/refresh') {
      return state.deleted
        ? json(401, {
            error: { code: 'TOKEN_INVALID', message: 'Session expired — sign in again' },
          })
        : json(200, { data: { accessToken: 'access-1' } });
    }
    if (path === '/auth/me') {
      const profile = me('2026-12-01T00:00:00.000Z', PRIVACY_NOTICE.version);
      profile.prefs.hideAmounts = state.hideAmounts;
      return json(200, { data: profile });
    }
    if (path === '/me/prefs' && method === 'PATCH') {
      state.hideAmounts = (JSON.parse(String(init.body)) as { hideAmounts: boolean }).hideAmounts;
      return json(204);
    }
    if (path === '/auth/change-password') {
      return options.wrongPassword
        ? json(400, {
            error: {
              code: 'INVALID_CREDENTIALS',
              message: 'Your current password is incorrect',
              details: {
                fields: [
                  { path: 'currentPassword', message: 'Your current password is incorrect' },
                ],
              },
            },
          })
        : json(200, { data: { accessToken: 'access-2' } });
    }
    if (path === '/me' && method === 'DELETE') {
      state.deleted = true;
      return json(204);
    }
    if (path === '/auth/logout') return json(204);
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };
  const calls = mockFetch(handler);
  const sent = (method: string, path: string) =>
    calls.filter((c) => (c.init.method ?? 'GET') === method && c.url.endsWith(path));
  return { state, calls, sent };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });

describe('settings page', () => {
  it('shows the account email and toggles hide amounts', async () => {
    const server = fakeServer();
    renderAt('/app/settings');
    const account = (await screen.findByRole('heading', { name: 'Account' })).closest('section');
    expect(account).toHaveTextContent('asha@example.com');

    const toggle = screen.getByRole('switch', { name: /Hide amounts/ });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    await waitFor(() => expect(server.sent('PATCH', '/me/prefs')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('PATCH', '/me/prefs')[0]?.init.body))).toEqual({
      hideAmounts: true,
    });
    await waitFor(() => expect(screen.getByRole('switch', { name: /Hide amounts/ })).toBeChecked());
  });

  it('checks the new password locally, then changes it and keeps the session', async () => {
    const server = fakeServer();
    renderAt('/app/settings');
    await screen.findByRole('heading', { name: 'Password' });

    type('Current password', 'blue-river-42');
    type('New password', 'green-hill-77');
    type('Confirm new password', 'green-hill-78');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('The passwords don’t match')).toBeInTheDocument();
    expect(server.sent('POST', '/auth/change-password')).toHaveLength(0);

    type('Confirm new password', 'green-hill-77');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    await waitFor(() => expect(server.sent('POST', '/auth/change-password')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('POST', '/auth/change-password')[0]?.init.body))).toEqual({
      currentPassword: 'blue-river-42',
      newPassword: 'green-hill-77',
    });
    expect(await screen.findByText('Password changed')).toBeInTheDocument();
  });

  it('shows the server’s error on the current-password field', async () => {
    fakeServer({ wrongPassword: true });
    renderAt('/app/settings');
    await screen.findByRole('heading', { name: 'Password' });
    type('Current password', 'not-my-pass-1');
    type('New password', 'green-hill-77');
    type('Confirm new password', 'green-hill-77');
    fireEvent.click(screen.getByRole('button', { name: 'Change password' }));
    expect(await screen.findByText('Your current password is incorrect')).toBeInTheDocument();
  });

  it('deletes the account only after typing DELETE and the password, then signs out', async () => {
    const server = fakeServer();
    const { router } = renderAt('/app/settings');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });

    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete everything' }));
    expect(
      await within(dialog).findByText('Type DELETE to confirm', { selector: 'p' }),
    ).toBeInTheDocument();
    expect(server.sent('DELETE', '/me')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Type DELETE to confirm'), {
      target: { value: 'DELETE' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete everything' }));
    // SEC-5: the password is required too.
    expect(await within(dialog).findByText('Enter your password')).toBeInTheDocument();
    expect(server.sent('DELETE', '/me')).toHaveLength(0);

    fireEvent.change(within(dialog).getByLabelText('Your password'), {
      target: { value: 'blue-river-42' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete everything' }));
    await waitFor(() => expect(server.sent('DELETE', '/me')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('DELETE', '/me')[0]?.init.body))).toEqual({
      currentPassword: 'blue-river-42',
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });
});
