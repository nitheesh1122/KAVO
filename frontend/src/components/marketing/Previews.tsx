import type { CategorySource } from '@kavo/shared';
import {
  Check,
  ClipboardCheck,
  Copy,
  FileWarning,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { CategoryBars } from '../charts/CategoryBars';
import { CategoryBadge } from '../domain/CategoryBadge';
import { CurrencyText } from '../ui/CurrencyText';

/**
 * Product illustrations for the marketing page, drawn with the app's own
 * components and clearly marked example figures — never real customer data.
 */

export function ExampleTag() {
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-sm font-semibold text-kavo-navy-soft">
      Example
    </span>
  );
}

/** A browser window frame around a preview. */
export function BrowserFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure
      aria-label={label}
      className="overflow-hidden rounded-[20px] border border-kavo-border bg-white shadow-[0_24px_60px_-20px_rgb(15_23_42/0.25)]"
    >
      <div
        aria-hidden="true"
        className="flex items-center gap-1.5 border-b border-kavo-border bg-kavo-bg px-4 py-3"
      >
        <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
        <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
        <span className="ml-3 h-5 flex-1 rounded-full bg-white" />
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </figure>
  );
}

/** A phone frame around a preview. */
export function PhoneFrame({ children, label }: { children: ReactNode; label: string }) {
  return (
    <figure
      aria-label={label}
      className="w-[260px] rounded-[36px] border-[6px] border-kavo-navy bg-white p-3 shadow-[0_24px_60px_-20px_rgb(15_23_42/0.35)]"
    >
      <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-slate-200" />
      {children}
    </figure>
  );
}

export function DashboardPreview() {
  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-kavo-gray">December</p>
        <ExampleTag />
      </div>
      <p className="mt-1 text-sm text-kavo-gray">Left after spending</p>
      <CurrencyText amountMinor={2_354_210} className="text-xl font-extrabold" />
      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-input bg-kavo-bg px-3 py-2">
          <p className="text-sm text-kavo-gray">Income</p>
          <CurrencyText amountMinor={8_500_000} className="text-sm" />
        </div>
        <div className="rounded-input bg-kavo-bg px-3 py-2">
          <p className="text-sm text-kavo-gray">Spending</p>
          <CurrencyText amountMinor={-6_145_790} className="text-sm" />
        </div>
      </div>
      <div className="mt-5">
        <CategoryBars
          data={[
            { category: 'Rent & Housing', totalMinor: -2_800_000, shareBp: 4556 },
            { category: 'Food & Dining', totalMinor: -1_265_400, shareBp: 2059 },
            { category: 'Groceries', totalMinor: -982_150, shareBp: 1598 },
          ]}
        />
      </div>
    </div>
  );
}

const ROWS: { text: string; category: string; source: CategorySource; amount: number }[] = [
  { text: 'Salary', category: 'Income', source: 'jev', amount: 8_500_000 },
  { text: 'Corner Store', category: 'Groceries', source: 'jev', amount: -34_419 },
  { text: 'Metro card top-up', category: 'Transport', source: 'user', amount: -50_000 },
  { text: 'City Pharmacy', category: 'Health', source: 'jev', amount: -125_050 },
];

export function TransactionsPreview() {
  return (
    <ul className="divide-y divide-kavo-border">
      {ROWS.map((row) => (
        <li key={row.text} className="flex items-start justify-between gap-2 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-kavo-ink">{row.text}</p>
            <CategoryBadge category={row.category} source={row.source} className="mt-1" />
          </div>
          <CurrencyText amountMinor={row.amount} showIcon={false} className="shrink-0 text-sm" />
        </li>
      ))}
    </ul>
  );
}

export function ReviewPreview() {
  return (
    <div className="rounded-card border border-kavo-border bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-kavo-ink">UPI/SHARMA STORES/Order</p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-kavo-amber-ink">
            <ClipboardCheck aria-hidden="true" className="h-4 w-4" />
            Needs review
          </p>
        </div>
        <CurrencyText amountMinor={-64_000} className="text-sm" />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-input bg-kavo-amber-tint px-3 py-2">
        <span className="text-sm font-semibold text-kavo-amber-ink">Is it…</span>
        {['Groceries', 'Shopping'].map((c) => (
          <span
            key={c}
            className="rounded-full border border-kavo-border bg-white px-3 py-1 text-sm font-semibold text-kavo-ink"
          >
            {c}
          </span>
        ))}
        <span className="inline-flex items-center gap-1 px-2 text-sm font-semibold text-kavo-navy">
          <Check aria-hidden="true" className="h-4 w-4" />
          Other is right
        </span>
      </div>
    </div>
  );
}

export function InsightsPreview() {
  const lines = [
    { icon: TrendingUp, text: 'Food & Dining up 18% vs November' },
    { icon: TrendingDown, text: 'Transport down 9% vs November' },
    { icon: Minus, text: 'Income about the same as November' },
  ];
  return (
    <ul className="space-y-2">
      {lines.map(({ icon: Icon, text }) => (
        <li
          key={text}
          className="flex items-center gap-2 rounded-full border border-kavo-border bg-white px-3.5 py-2 text-sm font-semibold text-kavo-ink shadow-sm"
        >
          <Icon aria-hidden="true" className="h-4 w-4 text-kavo-navy-soft" />
          {text}
        </li>
      ))}
    </ul>
  );
}

export function DuplicatesPreview() {
  return (
    <div className="grid grid-cols-3 gap-2">
      {[
        { icon: Check, label: 'added', value: 4 },
        { icon: Copy, label: 'already there', value: 38 },
        { icon: FileWarning, label: 'unreadable', value: 0 },
      ].map(({ icon: Icon, label, value }) => (
        <div key={label} className="rounded-input bg-white px-3 py-3 text-center shadow-sm">
          <Icon aria-hidden="true" className="mx-auto h-5 w-5 text-kavo-navy-soft" />
          <p className="num mt-1 text-lg font-extrabold text-kavo-navy">{value}</p>
          <p className="text-sm text-kavo-gray">{label}</p>
        </div>
      ))}
    </div>
  );
}
