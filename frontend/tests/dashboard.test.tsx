import { PRIVACY_NOTICE } from '@kavo/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resolveRange } from '../src/features/dashboard/range';
import { setAccessToken } from '../src/lib/api';
import { type Handler, json, me, mockFetch, renderAt } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
  sessionStorage.clear();
});

interface Options {
  latest?: string | null;
  failSummary?: boolean;
  hideAmounts?: boolean;
}

function fakeServer(options: Options = {}) {
  const latest = options.latest === undefined ? '2026-12-30T00:00:00.000Z' : options.latest;
  let summaryCalls = 0;
  const handler: Handler = (url) => {
    const path = url.replace(/^.*\/api\/v1/, '');
    if (path === '/auth/refresh') return json(200, { data: { accessToken: 'access-1' } });
    if (path === '/auth/me') {
      const profile = me('2026-12-01T00:00:00.000Z', PRIVACY_NOTICE.version);
      profile.prefs.hideAmounts = options.hideAmounts ?? false;
      return json(200, { data: profile });
    }
    if (path === '/dashboard/bounds') {
      return json(200, {
        data: { earliest: latest ? '2026-09-01T00:00:00.000Z' : null, latest },
      });
    }
    if (path.startsWith('/dashboard/summary')) {
      summaryCalls += 1;
      if (options.failSummary && summaryCalls === 1) {
        return json(500, { error: { code: 'INTERNAL', message: 'Server trouble' } });
      }
      return json(200, {
        data: {
          totalIncomeMinor: 8500000,
          totalExpenseMinor: -2345678,
          netMinor: 6154322,
          transferNetMinor: -1000000,
          count: 25,
        },
      });
    }
    if (path.startsWith('/dashboard/by-category')) {
      return json(200, {
        data: [
          { category: 'Food & Dining', totalMinor: -1500000, shareBp: 6395 },
          { category: 'Groceries', totalMinor: -845678, shareBp: 3605 },
        ],
      });
    }
    if (path.startsWith('/dashboard/trend')) {
      return json(200, {
        data: [7, 8, 9, 10, 11, 12].map((month) => ({
          year: 2026,
          month,
          incomeMinor: month === 10 ? 0 : 8500000,
          expenseMinor: month === 10 ? 0 : -2345678,
        })),
      });
    }
    if (path.startsWith('/dashboard/insights')) {
      return json(200, {
        data: [
          { kind: 'spending_change', text: 'Spending up 12% vs November', deltaPct: 12 },
          {
            kind: 'category_new',
            text: 'New spending on Travel this month',
            deltaPct: null,
            category: 'Travel',
          },
        ],
      });
    }
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };
  const calls = mockFetch(handler);
  return { calls, last: (prefix: string) => calls.filter((c) => c.url.includes(prefix)).at(-1) };
}

describe('resolveRange', () => {
  it('anchors presets on the latest transaction month', () => {
    const latest = '2026-12-30T00:00:00.000Z';
    expect(resolveRange('month', latest)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(resolveRange('3m', latest)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(resolveRange('6m', '2026-02-10T00:00:00.000Z')).toEqual({
      from: '2025-09-01',
      to: '2026-02-28',
    });
    expect(resolveRange('all', latest)).toEqual({});
    expect(resolveRange('month', null)).toEqual({});
  });
});

describe('dashboard page', () => {
  it('shows the upload call to action when there is no data', async () => {
    fakeServer({ latest: null });
    renderAt('/app/dashboard');
    expect(await screen.findByRole('heading', { name: 'Nothing to show yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Upload a statement' })).toHaveAttribute(
      'href',
      '/app/uploads',
    );
  });

  it('shows totals, insights, the breakdown and the trend for the latest month', async () => {
    const server = fakeServer();
    renderAt('/app/dashboard');

    expect(await screen.findByText('Net for this period')).toBeInTheDocument();
    expect(screen.getByText('₹61,543.22')).toBeInTheDocument();
    expect(screen.getByText('Net for this period').parentElement).toHaveTextContent(
      'IncomeMoney in: +₹85,000.00',
    );
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getByText(/₹10,000.00 moved out overall/)).toBeInTheDocument();
    expect(server.last('/dashboard/summary')?.url).toContain('from=2026-12-01&to=2026-12-31');

    const insights = await screen.findByRole('list', { name: 'This month at a glance' });
    expect(insights).toHaveTextContent('Spending up 12% vs November');
    expect(server.last('/dashboard/insights')?.url).toContain('month=2026-12');

    const bars = await screen.findByRole('list', { name: 'Spending by category' });
    expect(within(bars).getAllByRole('listitem')[0]).toHaveTextContent(
      'Food & Dining₹15,000.0064%',
    );

    fireEvent.click(screen.getByText('Show as table'));
    const table = screen.getByRole('table');
    expect(within(table).getByRole('rowheader', { name: 'October 2026' })).toBeInTheDocument();
    expect(within(table).getAllByRole('row')).toHaveLength(7);
    expect(screen.getByRole('group', { name: 'Income and spending by month' })).toBeInTheDocument();
  });

  it('switches the range, keeps it in the URL and remembers it for the session', async () => {
    const server = fakeServer();
    const { router } = renderAt('/app/dashboard');
    const threeMonths = await screen.findByRole('button', { name: '3 months' });
    expect(screen.getByRole('button', { name: 'Latest month' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    fireEvent.click(threeMonths);
    await waitFor(() => expect(router.state.location.search).toBe('?range=3m'));
    await waitFor(() =>
      expect(server.last('/dashboard/summary')?.url).toContain('from=2026-10-01&to=2026-12-31'),
    );
    expect(sessionStorage.getItem('kavo.dashboard.range')).toBe('3m');

    fireEvent.click(screen.getByRole('button', { name: 'All time' }));
    await waitFor(() => expect(server.last('/dashboard/summary')?.url).toMatch(/summary$/));
  });

  it('retries a section that failed to load', async () => {
    fakeServer({ failSummary: true });
    renderAt('/app/dashboard');
    expect(await screen.findByText('We couldn’t load your totals')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Net for this period')).toBeInTheDocument();
  });

  it('masks amounts when the user hides them', async () => {
    fakeServer({ hideAmounts: true });
    renderAt('/app/dashboard');
    expect(await screen.findByText('Net for this period')).toBeInTheDocument();
    expect(screen.queryByText('₹61,543.22')).not.toBeInTheDocument();
    expect(screen.getAllByText('Amount hidden').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Amounts are hidden.')).toHaveLength(2);
  });
});
