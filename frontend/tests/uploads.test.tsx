import { PRIVACY_NOTICE, type UploadBatchView } from '@kavo/shared';
import { QueryClient } from '@tanstack/react-query';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { setAccessToken } from '../src/lib/api';
import { type Handler, json, me, mockFetch, renderAt } from './helpers';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setAccessToken(null);
});

const COMPLETED = '2026-12-01T00:00:00.000Z';

function batchView(overrides: Partial<UploadBatchView> = {}): UploadBatchView {
  return {
    id: 'b1',
    filename: 'statement.csv',
    fileSize: 2048,
    status: 'done',
    failureCode: null,
    confirmationReasons: [],
    headers: ['Txn Date', 'Description', 'Debit', 'Credit', 'Balance'],
    columnMapping: {},
    mappingConfidence: {},
    dateFormat: null,
    layout: null,
    counts: { total: 25, imported: 25, duplicates: 0, failed: 0 },
    rowErrors: [],
    decisionStats: { calls: 1, cacheHits: 0, costUsd: 0, reviewCount: 0, degraded: false },
    createdAt: '2026-12-10T09:00:00.000Z',
    finishedAt: '2026-12-10T09:00:02.000Z',
    ...overrides,
  };
}

interface FakeOptions {
  completedAt?: string | null;
  privacyVersion?: number | null;
  /** Successive answers for GET /uploads/:id (the last one repeats). */
  batches?: UploadBatchView[];
  history?: UploadBatchView[];
  upload?: () => Response;
}

/** A small stateful stand-in for the API, recording every call. */
function fakeServer(options: FakeOptions = {}) {
  const state = {
    completedAt: options.completedAt ?? null,
    privacyVersion: options.privacyVersion ?? null,
    batchReads: 0,
  };
  const handler: Handler = (url, init) => {
    const method = init.method ?? 'GET';
    const path = url.replace(/^.*\/api\/v1/, '');
    if (path === '/auth/refresh') return json(200, { data: { accessToken: 'access-1' } });
    if (path === '/auth/me') {
      return json(200, { data: me(state.completedAt, state.privacyVersion) });
    }
    if (path === '/me/prefs' && method === 'PATCH') {
      state.privacyVersion = (
        JSON.parse(String(init.body)) as { privacyNoticeVersion: number }
      ).privacyNoticeVersion;
      return json(204);
    }
    if (path === '/me/onboarding/complete' && method === 'POST') {
      state.completedAt = COMPLETED;
      return json(204);
    }
    if (path === '/uploads' && method === 'POST') {
      return options.upload?.() ?? json(202, { data: { batchId: 'b1', status: 'queued' } });
    }
    if (path.startsWith('/uploads?') || path === '/uploads') {
      return json(200, { data: options.history ?? [], meta: { nextCursor: null } });
    }
    if (/^\/uploads\/b\d+\/rows/.test(path)) {
      return json(200, {
        data: [
          {
            id: 't1',
            date: '2026-12-02T00:00:00.000Z',
            description: 'UPI/1234/CORNER STORE/Groceries',
            amountMinor: -34419,
            kind: 'expense',
            category: 'Other',
            categorySource: 'import',
            categoryConfidence: null,
            reviewStatus: 'pending',
          },
          {
            id: 't2',
            date: '2026-12-01T00:00:00.000Z',
            description: 'NEFT/ACME LTD/SALARY',
            amountMinor: 8500000,
            kind: 'income',
            category: 'Income',
            categorySource: 'jev',
            categoryConfidence: 0.91,
            reviewStatus: 'none',
          },
        ],
      });
    }
    if (/^\/uploads\/b\d+\/mapping$/.test(path) && method === 'POST') {
      return json(202, { data: { batchId: 'b1', status: 'queued' } });
    }
    if (/^\/uploads\/b\d+$/.test(path)) {
      const list = options.batches ?? [batchView()];
      const answer = list[Math.min(state.batchReads, list.length - 1)];
      state.batchReads += 1;
      return json(200, { data: answer });
    }
    return json(404, { error: { code: 'NOT_FOUND', message: 'Resource not found' } });
  };
  const calls = mockFetch(handler);
  const sent = (method: string, path: string) =>
    calls.filter((c) => (c.init.method ?? 'GET') === method && c.url.endsWith(path));
  return { state, calls, sent };
}

const csv = (name = 'statement.csv') => new File(['Date,Amount\n'], name, { type: 'text/csv' });

const chooseFile = async (file: File) => {
  const input = await screen.findByLabelText('Bank statement CSV file');
  fireEvent.change(input, { target: { files: [file] } });
};

describe('onboarding upload', () => {
  it('shows the privacy notice before the first upload, then uploads and polls', async () => {
    const server = fakeServer({
      batches: [batchView({ status: 'processing' }), batchView({ status: 'done' })],
    });
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const { router } = renderAt('/onboarding/upload');
    expect(
      await screen.findByRole('heading', { name: 'Upload your first statement' }),
    ).toBeInTheDocument();

    await chooseFile(csv());
    const dialog = await screen.findByRole('dialog', { name: 'Before you upload' });
    expect(within(dialog).getByText(PRIVACY_NOTICE.headline)).toBeInTheDocument();
    expect(server.sent('POST', '/uploads')).toHaveLength(0);

    fireEvent.click(within(dialog).getByRole('button', { name: 'I understand, continue' }));

    await waitFor(() => expect(server.sent('POST', '/uploads')).toHaveLength(1));
    const [prefs] = server.sent('PATCH', '/me/prefs');
    expect(JSON.parse(String(prefs?.init.body))).toEqual({
      privacyNoticeVersion: PRIVACY_NOTICE.version,
    });
    const upload = server.sent('POST', '/uploads')[0];
    expect(upload?.init.body).toBeInstanceOf(FormData);
    expect((upload?.init.body as FormData).get('file')).toBeInstanceOf(File);
    expect(new Headers(upload?.init.headers).has('content-type')).toBe(false);

    expect(await screen.findByText('Reading your transactions…')).toBeInTheDocument();
    expect(router.state.location.search).toBe('?batch=b1');
    expect(await screen.findByText('Import finished', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See what we found' })).toHaveAttribute(
      'href',
      '/onboarding/confirm?batch=b1',
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // Cached money views are refreshed once the rows are in (PERF-3 staleTime).
    const invalidatedKeys = invalidate.mock.calls.map((c) => c[0]?.queryKey?.[0]);
    expect(invalidatedKeys).toEqual(
      expect.arrayContaining(['transactions', 'dashboard', 'budgets', 'reminders']),
    );
  });

  it('does not upload when the notice is dismissed', async () => {
    const server = fakeServer();
    renderAt('/onboarding/upload');

    await chooseFile(csv());
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await chooseFile(csv());
    await screen.findByRole('dialog');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    expect(server.sent('POST', '/uploads')).toHaveLength(0);
    expect(server.sent('PATCH', '/me/prefs')).toHaveLength(0);
  });

  it('skips the notice once accepted and rejects non-CSV files locally', async () => {
    const server = fakeServer({ privacyVersion: PRIVACY_NOTICE.version });
    renderAt('/onboarding/upload');

    await chooseFile(csv('statement.pdf'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a .csv file');
    expect(server.sent('POST', '/uploads')).toHaveLength(0);

    await chooseFile(csv());
    await waitFor(() => expect(server.sent('POST', '/uploads')).toHaveLength(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains a file the server could not read', async () => {
    fakeServer({
      privacyVersion: PRIVACY_NOTICE.version,
      upload: () =>
        json(400, {
          error: {
            code: 'UPLOAD_PARSE_FAILED',
            message: 'We could not read that file',
            details: { reason: 'NO_HEADER' },
          },
        }),
    });
    renderAt('/onboarding/upload');
    await chooseFile(csv());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'We couldn’t find a header row with column names.',
    );
  });
});

describe('column confirmation', () => {
  const waiting = batchView({
    id: 'b2',
    status: 'needs_confirmation',
    confirmationReasons: ['MAPPING_UNAVAILABLE', 'DATE_AMBIGUOUS'],
    preview: [['01/11/2026', 'NEFT/ACME LTD/SALARY', '', '85000.00', '127150.50']],
    counts: { total: 0, imported: 0, duplicates: 0, failed: 0 },
  });

  it('checks the choices, then sends the mapping and date order', async () => {
    const server = fakeServer({
      completedAt: COMPLETED,
      privacyVersion: PRIVACY_NOTICE.version,
      batches: [waiting],
    });
    renderAt('/app/uploads?batch=b2');

    expect(await screen.findByText(/match the columns yourself/)).toBeInTheDocument();
    // Each column choice shows an example from the file instead of a preview table.
    expect(screen.getByLabelText('Description column')).toHaveTextContent(
      'Description — e.g. NEFT/ACME LTD/SALARY',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continue import' }));
    expect(await screen.findAllByText('Choose a column')).not.toHaveLength(0);
    expect(screen.getByRole('alert')).toHaveTextContent('Choose how dates are written');
    expect(server.sent('POST', '/uploads/b2/mapping')).toHaveLength(0);

    const pick = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fireEvent.click(screen.getByLabelText(/Separate Money in and Money out/));
    pick('Date column', 'Txn Date');
    pick('Description column', 'Description');
    pick('Money out column', 'Debit');
    pick('Money in column', 'Credit');
    fireEvent.click(screen.getByLabelText(/Day first/));
    fireEvent.click(screen.getByRole('button', { name: 'Continue import' }));

    await waitFor(() => expect(server.sent('POST', '/uploads/b2/mapping')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('POST', '/uploads/b2/mapping')[0]?.init.body))).toEqual({
      mapping: { date: 'Txn Date', description: 'Description', debit: 'Debit', credit: 'Credit' },
      dateFormat: 'DD/MM/YYYY',
    });
  });

  it('pre-fills a suggested mapping and does not ask for dates when they are clear', async () => {
    const server = fakeServer({
      completedAt: COMPLETED,
      privacyVersion: PRIVACY_NOTICE.version,
      batches: [
        {
          ...waiting,
          confirmationReasons: ['MAPPING_UNCERTAIN'],
          columnMapping: { date: 'Txn Date', description: 'Description', amount: 'Credit' },
        },
      ],
    });
    renderAt('/app/uploads?batch=b2');

    expect(await screen.findByLabelText('Amount column')).toHaveValue('Credit');
    expect(screen.queryByText('How are dates written?')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue import' }));
    await waitFor(() => expect(server.sent('POST', '/uploads/b2/mapping')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('POST', '/uploads/b2/mapping')[0]?.init.body))).toEqual({
      mapping: { date: 'Txn Date', description: 'Description', amount: 'Credit' },
    });
  });
});

describe('date-only confirmation', () => {
  it('asks just for the date order when the columns are already known', async () => {
    const server = fakeServer({
      completedAt: COMPLETED,
      privacyVersion: PRIVACY_NOTICE.version,
      batches: [
        batchView({
          id: 'b2',
          status: 'needs_confirmation',
          confirmationReasons: ['DATE_AMBIGUOUS'],
          columnMapping: { date: 'Txn Date', description: 'Description', amount: 'Credit' },
        }),
      ],
    });
    renderAt('/app/uploads?batch=b2');

    expect(await screen.findByText(/We found your columns/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Date column')).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Month first/));
    fireEvent.click(screen.getByRole('button', { name: 'Continue import' }));
    await waitFor(() => expect(server.sent('POST', '/uploads/b2/mapping')).toHaveLength(1));
    expect(JSON.parse(String(server.sent('POST', '/uploads/b2/mapping')[0]?.init.body))).toEqual({
      mapping: { date: 'Txn Date', description: 'Description', amount: 'Credit' },
      dateFormat: 'MM/DD/YYYY',
    });
  });
});

describe('upload results and history', () => {
  it('reports counts, unreadable rows and the degraded state', async () => {
    fakeServer({
      completedAt: COMPLETED,
      privacyVersion: PRIVACY_NOTICE.version,
      batches: [
        batchView({
          counts: { total: 23, imported: 18, duplicates: 0, failed: 5 },
          rowErrors: [{ line: 20, code: 'INVALID_DATE', column: 'Txn Date' }],
          decisionStats: { calls: 0, cacheHits: 0, costUsd: 0, reviewCount: 18, degraded: true },
        }),
      ],
    });
    renderAt('/app/uploads?batch=b1');

    expect(await screen.findByText('Import finished')).toBeInTheDocument();
    expect(screen.getByText('transactions added').previousSibling).toHaveTextContent('18');
    expect(screen.getByText('rows we couldn’t read').previousSibling).toHaveTextContent('5');
    expect(screen.getByText('Sorting is paused for now')).toBeInTheDocument();
    expect(screen.getByText('Line 20: date could not be read (Txn Date)')).toBeInTheDocument();
  });

  it('shows a failed batch with its reason and lets the user start over', async () => {
    fakeServer({
      completedAt: COMPLETED,
      privacyVersion: PRIVACY_NOTICE.version,
      batches: [batchView({ status: 'failed', failureCode: 'NO_VALID_ROWS' })],
    });
    const { router } = renderAt('/app/uploads?batch=b1');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'None of the rows could be read with the columns chosen.',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Try another file' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(await screen.findByLabelText('Bank statement CSV file')).toBeInTheDocument();
  });

  it('lists past uploads with a text status and opens one', async () => {
    fakeServer({
      completedAt: COMPLETED,
      privacyVersion: PRIVACY_NOTICE.version,
      history: [
        batchView({ id: 'b3', filename: 'november.csv' }),
        batchView({ id: 'b4', filename: 'october.csv', status: 'needs_confirmation' }),
      ],
    });
    const { router } = renderAt('/app/uploads');

    const item = await screen.findByRole('button', { name: /november\.csv/ });
    expect(item).toHaveTextContent('Imported');
    expect(item).toHaveTextContent('25 added');
    expect(screen.getByRole('button', { name: /october\.csv/ })).toHaveTextContent(
      'Needs your input',
    );
    fireEvent.click(item);
    await waitFor(() => expect(router.state.location.search).toBe('?batch=b3'));
  });
});

describe('onboarding confirm', () => {
  it('lists the least certain rows first and finishes onboarding', async () => {
    const server = fakeServer({ privacyVersion: PRIVACY_NOTICE.version });
    const { router } = renderAt('/onboarding/confirm?batch=b1');

    expect(
      await screen.findByRole('heading', { name: 'Here’s what we found' }),
    ).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Imported transactions' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('UPI/1234/CORNER STORE/Groceries');
    expect(items[0]).toHaveTextContent('Not sorted yet');
    expect(items[0]).toHaveTextContent('Needs review');
    expect(items[0]).toHaveTextContent('Money out');
    expect(items[1]).toHaveTextContent('Sorted by Kavo · 91% sure');

    fireEvent.click(screen.getByRole('button', { name: 'Looks good — go to my dashboard' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/app/dashboard');
    expect(server.sent('POST', '/me/onboarding/complete')).toHaveLength(1);
  });

  it('sends a visit without a batch back to the upload step', async () => {
    fakeServer();
    const { router } = renderAt('/onboarding/confirm');
    expect(
      await screen.findByRole('heading', { name: 'Upload your first statement' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/onboarding/upload');
  });
});
