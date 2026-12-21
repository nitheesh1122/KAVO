import { PRIVACY_NOTICE, type TransactionView } from '@kavo/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { type Handler, json, me, mockFetch, renderAt } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
  sessionStorage.clear();
});

const repeated: TransactionView = {
  id: 't9',
  batchId: 'b2',
  date: '2026-12-02T00:00:00.000Z',
  description: 'NEFT/999/LANDLORD/RENT',
  merchantKey: 'landlord',
  amountMinor: -2500000,
  kind: 'expense',
  category: 'Rent & Housing',
  categorySource: 'jev',
  categoryConfidence: 0.95,
  reviewStatus: 'pending',
  review: null,
  isRecurringFlag: false,
  recurringDueDate: null,
  duplicateOf: {
    reviewId: 'r9',
    id: 't1',
    date: '2026-12-01T00:00:00.000Z',
    description: 'NEFT/111/LANDLORD/RENT',
  },
};

function server(jevBreaker: 'closed' | 'open' | 'unconfigured') {
  const handler: Handler = (url, init) => {
    const path = url.replace(/^.*\/api\/v1/, '');
    if (path === '/auth/refresh') return json(200, { data: { accessToken: 'access-1' } });
    if (path === '/auth/me') {
      return json(200, { data: me('2026-12-01T00:00:00.000Z', PRIVACY_NOTICE.version) });
    }
    if (path === '/healthz') return json(200, { data: { ok: true, db: 'up', jevBreaker } });
    if (path.startsWith('/transactions')) {
      return json(200, { data: [repeated], meta: { nextCursor: null, pendingReview: 1 } });
    }
    if (path === '/review/r9/resolve' && init.method === 'POST') return json(204);
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };
  const calls = mockFetch(handler);
  return {
    sent: (path: string) =>
      calls.filter((c) => (c.init.method ?? 'GET') === 'POST' && c.url.endsWith(path)),
  };
}

describe('near-duplicate questions on transactions', () => {
  it('names the earlier row and resolves with keep or delete', async () => {
    const s = server('closed');
    renderAt('/app/transactions');
    const list = await screen.findByRole('list', { name: 'Transactions' });
    const row = within(list).getAllByRole('listitem')[0] as HTMLElement;
    expect(row).toHaveTextContent('Possible duplicate of “NEFT/111/LANDLORD/RENT” on 1 Dec 2026.');

    fireEvent.click(within(row).getByRole('button', { name: 'Keep both' }));
    await waitFor(() => expect(s.sent('/review/r9/resolve')).toHaveLength(1));
    expect(JSON.parse(String(s.sent('/review/r9/resolve')[0]?.init.body))).toEqual({
      value: 'keep',
    });

    fireEvent.click(within(row).getByRole('button', { name: 'Delete this one' }));
    await waitFor(() => expect(s.sent('/review/r9/resolve')).toHaveLength(2));
    expect(JSON.parse(String(s.sent('/review/r9/resolve')[1]?.init.body))).toEqual({
      value: 'delete',
    });
  });
});

describe('automatic sorting banner', () => {
  it('says when sorting is paused, and can be dismissed for the session', async () => {
    server('open');
    renderAt('/app/transactions');
    expect(await screen.findByText('Automatic sorting is paused.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Automatic sorting is paused.')).not.toBeInTheDocument();
    expect(sessionStorage.getItem('kavo.jevBanner.dismissed')).toBe('open');
  });

  it('explains when sorting is not switched on, and stays quiet when it works', async () => {
    server('unconfigured');
    const first = renderAt('/app/transactions');
    expect(await screen.findByText('Automatic sorting isn’t switched on yet.')).toBeInTheDocument();
    first.unmount();

    server('closed');
    renderAt('/app/transactions');
    await screen.findByRole('list', { name: 'Transactions' });
    expect(screen.queryByText(/Automatic sorting/)).not.toBeInTheDocument();
  });
});
