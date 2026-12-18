import {
  type BudgetStatusResponse,
  PRIVACY_NOTICE,
  type RemindersResponse,
  SEVERITY_LABELS,
} from '@kavo/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SEVERITY_DISPLAY } from '../src/features/budgets/severity';
import { setAccessToken } from '../src/lib/api';
import { type Handler, json, me, mockFetch, renderAt } from './helpers';

afterEach(() => {
  vi.unstubAllGlobals();
  setAccessToken(null);
});

const status: BudgetStatusResponse = {
  year: 2026,
  month: 12,
  daysElapsed: 18,
  daysInMonth: 31,
  degraded: false,
  budgets: [
    {
      id: 'b1',
      category: 'Food & Dining',
      limitMinor: 1000000,
      isActive: true,
      spentMinor: 950000,
      remainingMinor: 50000,
      pct: 95,
      severity: { label: 'close', willExceed: true, confidence: 0.9 },
      stale: false,
    },
    {
      id: 'b2',
      category: 'Travel',
      limitMinor: 500000,
      isActive: true,
      spentMinor: 600000,
      remainingMinor: -100000,
      pct: 120,
      severity: { label: 'over', willExceed: true, confidence: 0.8 },
      stale: true,
    },
    {
      id: 'b3',
      category: 'Health',
      limitMinor: 300000,
      isActive: true,
      spentMinor: 0,
      remainingMinor: 300000,
      pct: 0,
      severity: null,
      stale: false,
    },
  ],
};

const reminders: RemindersResponse = {
  degraded: false,
  dueSoon: [
    {
      transactionId: 't1',
      description: 'NEFT/LANDLORD/RENT',
      category: 'Rent & Housing',
      amountMinor: -2500000,
      nextDueDate: '2026-12-21T00:00:00.000Z',
      daysUntilDue: 3,
      paidThisCycle: false,
      priority: 'high',
      surfaced: true,
    },
  ],
  all: [
    {
      transactionId: 't1',
      description: 'NEFT/LANDLORD/RENT',
      category: 'Rent & Housing',
      amountMinor: -2500000,
      nextDueDate: '2026-12-21T00:00:00.000Z',
      daysUntilDue: 3,
      paidThisCycle: false,
      priority: 'high',
      surfaced: true,
    },
    {
      transactionId: 't2',
      description: 'UPI/MOBILE POSTPAID',
      category: 'Bills & Utilities',
      amountMinor: -59900,
      nextDueDate: '2026-12-21T00:00:00.000Z',
      daysUntilDue: 3,
      paidThisCycle: true,
      priority: 'low',
      surfaced: false,
    },
  ],
};

interface Options {
  status?: BudgetStatusResponse;
  rules?: { id: string; category: string; limitMinor: number; isActive: boolean }[];
  reminders?: RemindersResponse;
}

function fakeServer(options: Options = {}) {
  const handler: Handler = (url, init) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^.*\/api\/v1/, '');
    if (path === '/auth/refresh') return json(200, { data: { accessToken: 'access-1' } });
    if (path === '/auth/me') {
      return json(200, { data: me('2026-12-01T00:00:00.000Z', PRIVACY_NOTICE.version) });
    }
    if (path === '/budgets/status') return json(200, { data: options.status ?? status });
    if (path === '/budgets' && method === 'GET') {
      return json(200, {
        data:
          options.rules ??
          (options.status ?? status).budgets.map(({ id, category, limitMinor, isActive }) => ({
            id,
            category,
            limitMinor,
            isActive,
          })),
      });
    }
    if (path === '/budgets' && method === 'POST') return json(201, { data: {} });
    if (/^\/budgets\/b\d$/.test(path))
      return method === 'DELETE' ? json(204) : json(200, { data: {} });
    if (path === '/reminders') return json(200, { data: options.reminders ?? reminders });
    if (/^\/transactions\/t\d$/.test(path)) return json(200, { data: {} });
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };
  const calls = mockFetch(handler);
  const sent = (method: string, path: string) =>
    calls.filter((c) => (c.init.method ?? 'GET') === method && c.url.endsWith(path));
  return { sent };
}

const body = (call: { init: RequestInit } | undefined) =>
  JSON.parse(String(call?.init.body)) as unknown;

describe('severity display (D5 labels → words, icon and colour)', () => {
  it('covers every label and maps colour from the label only', () => {
    expect(Object.keys(SEVERITY_DISPLAY).sort()).toEqual([...SEVERITY_LABELS].sort());
    expect(SEVERITY_DISPLAY.on_track).toMatchObject({ tone: 'success', bar: 'bg-kavo-emerald' });
    expect(SEVERITY_DISPLAY.watch).toMatchObject({ tone: 'warning', bar: 'bg-kavo-amber' });
    expect(SEVERITY_DISPLAY.close).toMatchObject({ tone: 'warning', bar: 'bg-kavo-amber' });
    expect(SEVERITY_DISPLAY.over).toMatchObject({ tone: 'danger', bar: 'bg-kavo-coral' });
    const texts = Object.values(SEVERITY_DISPLAY).map((d) => d.text);
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe('budgets page', () => {
  it('shows each budget with its rating in words, the bar, hints and stale notes', async () => {
    fakeServer();
    renderAt('/app/budgets');
    const list = await screen.findByRole('list', { name: 'Budgets' });
    const [food, travel, health] = within(list).getAllByRole('listitem');

    expect(food).toHaveTextContent('Close to the limit');
    expect(food).toHaveTextContent('₹9,500.00 of ₹10,000.00 · 95% used');
    expect(food).toHaveTextContent('₹500.00 left');
    expect(food).toHaveTextContent('Likely to go over this month');
    expect(within(food as HTMLElement).getByRole('progressbar')).toHaveAttribute(
      'aria-valuetext',
      '95% used, Close to the limit',
    );

    expect(travel).toHaveTextContent('Over the limit');
    expect(travel).toHaveTextContent('₹1,000.00 over the limit');
    expect(travel).toHaveTextContent('Earlier rating');
    expect(travel).not.toHaveTextContent('Likely to go over');
    expect(within(travel as HTMLElement).getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '100',
    );

    expect(health).toHaveTextContent('Not rated yet');
    expect(screen.getByText('December 2026 · 18 of 31 days')).toBeInTheDocument();
  });

  it('warns when ratings are unavailable', async () => {
    fakeServer({ status: { ...status, degraded: true } });
    renderAt('/app/budgets');
    expect(await screen.findByText('Ratings are paused for now')).toBeInTheDocument();
  });

  it('adds a budget as integer paise and validates the form first', async () => {
    const server = fakeServer({ status: { ...status, budgets: [] }, rules: [] });
    renderAt('/app/budgets');
    expect(await screen.findByRole('heading', { name: 'No budgets yet' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add budget' }));
    await waitFor(() =>
      expect(screen.getByLabelText('Category')).toHaveAttribute('aria-invalid', 'true'),
    );
    expect(screen.getByText('Enter a monthly limit like 8,000')).toBeInTheDocument();
    expect(server.sent('POST', '/budgets')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Groceries' } });
    fireEvent.change(screen.getByLabelText('Monthly limit (₹)'), { target: { value: '8,000.50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add budget' }));
    await waitFor(() => expect(server.sent('POST', '/budgets')).toHaveLength(1));
    expect(body(server.sent('POST', '/budgets')[0])).toEqual({
      category: 'Groceries',
      limitMinor: 800050,
    });
    // Income can't be budgeted, and categories already budgeted aren't offered.
    expect(
      within(screen.getByLabelText('Category')).queryByRole('option', { name: 'Income' }),
    ).toBeNull();
  });

  it('pauses, resumes, edits and deletes', async () => {
    const server = fakeServer({
      rules: [
        { id: 'b1', category: 'Food & Dining', limitMinor: 1000000, isActive: true },
        { id: 'b4', category: 'Shopping', limitMinor: 200000, isActive: false },
      ],
    });
    renderAt('/app/budgets');
    const list = await screen.findByRole('list', { name: 'Budgets' });
    const food = within(list).getAllByRole('listitem')[0] as HTMLElement;

    fireEvent.click(within(food).getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(server.sent('PATCH', '/budgets/b1')).toHaveLength(1));
    expect(body(server.sent('PATCH', '/budgets/b1')[0])).toEqual({ isActive: false });

    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await waitFor(() => expect(server.sent('PATCH', '/budgets/b4')).toHaveLength(1));
    expect(body(server.sent('PATCH', '/budgets/b4')[0])).toEqual({ isActive: true });

    fireEvent.click(within(food).getByRole('button', { name: 'Edit limit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Food & Dining budget' });
    fireEvent.change(within(dialog).getByLabelText('Monthly limit (₹)'), {
      target: { value: '12000' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save limit' }));
    await waitFor(() => expect(server.sent('PATCH', '/budgets/b1')).toHaveLength(2));
    expect(body(server.sent('PATCH', '/budgets/b1')[1])).toEqual({ limitMinor: 1200000 });

    fireEvent.click(within(food).getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete the Food & Dining budget?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(server.sent('DELETE', '/budgets/b1')).toHaveLength(1));
  });
});

describe('reminders page', () => {
  it('lists what is due soon and every reminder, with paid and priority in words', async () => {
    fakeServer();
    renderAt('/app/reminders');
    const soon = await screen.findByRole('list', { name: 'Due soon' });
    expect(within(soon).getAllByRole('listitem')).toHaveLength(1);
    expect(soon).toHaveTextContent('NEFT/LANDLORD/RENT');
    expect(soon).toHaveTextContent('Due in 3 days');
    expect(soon).toHaveTextContent('Needs attention');

    const all = screen.getByRole('list', { name: 'All reminders' });
    expect(within(all).getAllByRole('listitem')).toHaveLength(2);
    expect(all).toHaveTextContent('Paid this month');
  });

  it('lists everything with a warning when due-soon judgments are unavailable', async () => {
    fakeServer({ reminders: { ...reminders, dueSoon: [], degraded: true } });
    renderAt('/app/reminders');
    expect(
      await screen.findByText('We can’t pick out what’s due soon right now'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Due soon' })).not.toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'All reminders' })).getAllByRole('listitem'),
    ).toHaveLength(2);
  });

  it('edits a due date and stops a reminder', async () => {
    const server = fakeServer();
    renderAt('/app/reminders');
    const all = await screen.findByRole('list', { name: 'All reminders' });
    const rent = within(all).getAllByRole('listitem')[0] as HTMLElement;

    fireEvent.click(within(rent).getByRole('button', { name: 'Edit' }));
    let dialog = await screen.findByRole('dialog', { name: 'Edit reminder' });
    expect(within(dialog).getByLabelText('Next due date')).toHaveValue('2026-12-21');
    fireEvent.change(within(dialog).getByLabelText('Next due date'), {
      target: { value: '2026-12-25' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save reminder' }));
    await waitFor(() => expect(server.sent('PATCH', '/transactions/t1')).toHaveLength(1));
    expect(body(server.sent('PATCH', '/transactions/t1')[0])).toEqual({
      isRecurringFlag: true,
      recurringDueDate: '2026-12-25',
    });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(within(rent).getByRole('button', { name: 'Edit' }));
    dialog = await screen.findByRole('dialog', { name: 'Edit reminder' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop reminding me' }));
    await waitFor(() => expect(server.sent('PATCH', '/transactions/t1')).toHaveLength(2));
    expect(body(server.sent('PATCH', '/transactions/t1')[1])).toEqual({ isRecurringFlag: false });
  });

  it('explains how to add a reminder when there are none', async () => {
    fakeServer({ reminders: { dueSoon: [], all: [], degraded: false } });
    renderAt('/app/reminders');
    expect(await screen.findByRole('heading', { name: 'No reminders yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to transactions' })).toHaveAttribute(
      'href',
      '/app/transactions',
    );
  });
});
