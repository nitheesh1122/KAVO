import { PRIVACY_NOTICE, type TransactionView } from '@kavo/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { type Handler, json, me, mockFetch, renderAt } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

function txn(overrides: Partial<TransactionView> = {}): TransactionView {
  return {
    id: 't1',
    batchId: 'b1',
    date: '2026-12-02T00:00:00.000Z',
    description: 'UPI/1234/CORNER STORE/Groceries',
    merchantKey: 'corner store',
    amountMinor: -34419,
    kind: 'expense',
    category: 'Other',
    categorySource: 'import',
    categoryConfidence: null,
    reviewStatus: 'pending',
    isRecurringFlag: false,
    recurringDueDate: null,
    duplicateOf: null,
    review: {
      id: 'r1',
      reason: 'LOW_CONFIDENCE',
      confidence: 0.4,
      candidates: [
        { value: 'Groceries', probability: 0.4 },
        { value: 'Shopping', probability: 0.3 },
      ],
    },
    ...overrides,
  };
}

const salary = txn({
  id: 't2',
  description: 'NEFT/ACME LTD/SALARY',
  amountMinor: 8500000,
  kind: 'income',
  category: 'Income',
  categorySource: 'jev',
  categoryConfidence: 0.95,
  reviewStatus: 'none',
  review: null,
});

interface Options {
  rows?: TransactionView[];
  nextCursor?: string | null;
  listStatus?: number;
}

function fakeServer(options: Options = {}) {
  const handler: Handler = (url, init) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^.*\/api\/v1/, '');
    if (path === '/auth/refresh') return json(200, { data: { accessToken: 'access-1' } });
    if (path === '/auth/me') {
      return json(200, { data: me('2026-12-01T00:00:00.000Z', PRIVACY_NOTICE.version) });
    }
    if (path.startsWith('/transactions?') || path === '/transactions') {
      if (options.listStatus) {
        return json(options.listStatus, { error: { code: 'INTERNAL', message: 'Server trouble' } });
      }
      const page = path.includes('cursor=') ? [salary] : (options.rows ?? [txn(), salary]);
      return json(200, {
        data: page,
        meta: {
          nextCursor: path.includes('cursor=') ? null : (options.nextCursor ?? null),
          pendingReview: 7,
        },
      });
    }
    if (/^\/transactions\/t\d$/.test(path) && method === 'PATCH') {
      return json(200, { data: txn({ categorySource: 'user', category: 'Groceries' }) });
    }
    if (/^\/transactions\/t\d$/.test(path) && method === 'DELETE') return json(204);
    if (/^\/transactions\/t\d\/apply-similar$/.test(path)) {
      return json(200, { data: { affected: 3, considered: 4, degraded: false } });
    }
    if (/^\/review\/r\d\/(resolve|dismiss)$/.test(path)) return json(204);
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };
  const calls = mockFetch(handler);
  const sent = (method: string, path: string) =>
    calls.filter((c) => (c.init.method ?? 'GET') === method && c.url.includes(path));
  return { calls, sent };
}

const rowFor = async (text: string) => {
  const list = await screen.findByRole('list', { name: 'Transactions' });
  const row = within(list)
    .getAllByRole('listitem')
    .find((li) => li.textContent?.includes(text));
  if (!row) throw new Error(`no row for ${text}`);
  return row;
};

describe('transactions page', () => {
  it('shows rows with source, review marker and direction in words, not colour alone', async () => {
    fakeServer();
    renderAt('/app/transactions');
    const corner = await rowFor('CORNER STORE');
    expect(corner).toHaveTextContent('Not sorted yet');
    expect(corner).toHaveTextContent('Needs review');
    expect(corner).toHaveTextContent('Money out');
    const pay = await rowFor('SALARY');
    expect(pay).toHaveTextContent('Sorted by Kavo');
    expect(pay).toHaveTextContent('Money in');
    expect(screen.getByRole('button', { name: 'Needs review (7)' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('keeps filters in the URL and sends them to the API', async () => {
    const server = fakeServer();
    const { router } = renderAt('/app/transactions');
    await rowFor('SALARY');

    fireEvent.click(screen.getByRole('button', { name: 'Needs review (7)' }));
    await waitFor(() => expect(router.state.location.search).toBe('?review=pending'));
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Groceries' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    await waitFor(() =>
      expect(new URLSearchParams(router.state.location.search).get('from')).toBe('2026-12-01'),
    );
    await waitFor(() => {
      const last = server.sent('GET', '/transactions?').at(-1)?.url ?? '';
      expect(last).toContain('review=pending');
      expect(last).toContain('category=Groceries');
      expect(last).toContain('from=2026-12-01');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('reads filters from the URL on load', async () => {
    const server = fakeServer();
    renderAt('/app/transactions?kind=income&q=salary');
    await rowFor('SALARY');
    expect(screen.getByLabelText('Kind')).toHaveValue('income');
    expect(screen.getByLabelText('Search descriptions')).toHaveValue('salary');
    expect(server.sent('GET', '/transactions?')[0]?.url).toContain('kind=income&q=salary');
  });

  it('resolves a review from a suggestion, then offers "apply to similar"', async () => {
    const server = fakeServer();
    renderAt('/app/transactions');
    const corner = await rowFor('CORNER STORE');
    fireEvent.click(within(corner).getByRole('button', { name: 'Groceries' }));

    await waitFor(() => expect(server.sent('POST', '/review/r1/resolve')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('POST', '/review/r1/resolve')[0]?.init.body))).toEqual({
      value: 'Groceries',
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Apply to similar' }));
    expect(await screen.findByText('Updated 3 similar transactions.')).toBeInTheDocument();
    expect(server.sent('POST', '/transactions/t1/apply-similar')).toHaveLength(1);
  });

  it('accepts the current category with "is right" and edits a category inline', async () => {
    const server = fakeServer();
    renderAt('/app/transactions');
    const corner = await rowFor('CORNER STORE');
    fireEvent.click(within(corner).getByRole('button', { name: 'Other is right' }));
    await waitFor(() => expect(server.sent('POST', '/review/r1/dismiss')).toHaveLength(1));

    const pay = await rowFor('SALARY');
    fireEvent.change(within(pay).getByLabelText('Category for NEFT/ACME LTD/SALARY'), {
      target: { value: 'Investments' },
    });
    await waitFor(() => expect(server.sent('PATCH', '/transactions/t2')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('PATCH', '/transactions/t2')[0]?.init.body))).toEqual({
      category: 'Investments',
    });
  });

  it('edits an amount as signed paise', async () => {
    const server = fakeServer();
    renderAt('/app/transactions');
    const corner = await rowFor('CORNER STORE');
    fireEvent.click(within(corner).getByRole('button', { name: 'Edit amount' }));

    const dialog = await screen.findByRole('dialog', { name: 'Edit amount' });
    const input = within(dialog).getByLabelText('Amount (₹)');
    expect(input).toHaveValue('344.19');
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save amount' }));
    expect(await within(dialog).findByText('Enter an amount like 1,250.50')).toBeInTheDocument();
    expect(server.sent('PATCH', '/transactions/t1')).toHaveLength(0);

    fireEvent.change(input, { target: { value: '1,250.5' } });
    fireEvent.click(within(dialog).getByLabelText('Money in'));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save amount' }));
    await waitFor(() => expect(server.sent('PATCH', '/transactions/t1')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('PATCH', '/transactions/t1')[0]?.init.body))).toEqual({
      amountMinor: 125050,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('deletes only after confirmation', async () => {
    const server = fakeServer();
    renderAt('/app/transactions');
    const pay = await rowFor('SALARY');
    fireEvent.click(within(pay).getByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this transaction?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(server.sent('DELETE', '/transactions/t2')).toHaveLength(0);

    fireEvent.click(within(pay).getByRole('button', { name: 'Delete' }));
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(() => expect(server.sent('DELETE', '/transactions/t2')).toHaveLength(1));
  });

  it('loads more with the cursor', async () => {
    const server = fakeServer({ rows: [txn()], nextCursor: 'next-1' });
    renderAt('/app/transactions');
    await rowFor('CORNER STORE');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await rowFor('SALARY');
    expect(server.sent('GET', 'cursor=next-1')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('distinguishes "no transactions" from "nothing matches" and shows errors', async () => {
    fakeServer({ rows: [] });
    const first = renderAt('/app/transactions');
    expect(await screen.findByRole('heading', { name: 'No transactions yet' })).toBeInTheDocument();
    first.unmount();

    fakeServer({ rows: [] });
    const second = renderAt('/app/transactions?category=Travel');
    expect(
      await screen.findByRole('heading', { name: 'Nothing matches these filters' }),
    ).toBeInTheDocument();
    second.unmount();

    fakeServer({ listStatus: 500 });
    renderAt('/app/transactions');
    expect(await screen.findByRole('alert')).toHaveTextContent('Server trouble');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
