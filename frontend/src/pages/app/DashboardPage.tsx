import type { UseQueryResult } from '@tanstack/react-query';
import { ArrowLeftRight, FileUp, Receipt } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { CategoryBars } from '../../components/charts/CategoryBars';
import { TrendChart } from '../../components/charts/TrendChart';
import { InsightStrip } from '../../components/domain/InsightStrip';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { Card } from '../../components/ui/Card';
import { CurrencyText } from '../../components/ui/CurrencyText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useSession } from '../../features/auth/sessionContext';
import {
  useByCategory,
  useDashboardBounds,
  useInsights,
  useSummary,
  useTrend,
} from '../../features/dashboard/api';
import { RANGE_PRESETS, resolveRange, useDashboardRange } from '../../features/dashboard/range';
import { cn } from '../../lib/cn';
import { formatDate, formatInr } from '../../lib/format';

/** Loading, error (with retry) and data states for one dashboard section. */
function Section<T>({
  query,
  label,
  skeleton,
  children,
}: {
  query: UseQueryResult<T>;
  label: string;
  skeleton: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Loading {label}</span>
        {skeleton}
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="space-y-3">
        <Alert tone="error" title={`We couldn’t load ${label}`}>
          {query.error.message}
        </Alert>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return <>{children(query.data)}</>;
}

function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-input bg-kavo-bg px-4 py-3">
      <p className="text-sm text-kavo-gray">{label}</p>
      <div className="mt-1 text-lg font-extrabold text-kavo-navy">{children}</div>
    </div>
  );
}

/** §8.2 Dashboard: range control, insight strip, net headline, tiles, breakdown, trend. */
export function DashboardPage() {
  const { me } = useSession();
  const hidden = me?.prefs.hideAmounts ?? false;
  const bounds = useDashboardBounds();
  const { preset, setPreset } = useDashboardRange();
  const latest = bounds.data?.latest ?? null;
  const range = bounds.data ? resolveRange(preset, latest) : null;

  const summary = useSummary(range);
  const categories = useByCategory(range);
  const trend = useTrend(range);
  const insights = useInsights(range);

  const header = (
    <div>
      <p className="text-sm font-semibold text-kavo-gray">Welcome back 👋</p>
      <h1 className="text-xl font-extrabold text-kavo-navy">Dashboard</h1>
    </div>
  );

  if (bounds.isPending) {
    return (
      <section>
        {header}
        <div role="status" className="mt-6 space-y-4">
          <span className="sr-only">Loading your dashboard</span>
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </section>
    );
  }
  if (bounds.isError) {
    return (
      <section>
        {header}
        <div className="mt-6 space-y-3">
          <Alert tone="error" title="We couldn’t load your dashboard">
            {bounds.error.message}
          </Alert>
          <Button variant="secondary" onClick={() => void bounds.refetch()}>
            Try again
          </Button>
        </div>
      </section>
    );
  }
  if (!latest) {
    return (
      <section>
        {header}
        <Card className="mt-6">
          <EmptyState
            icon={FileUp}
            tone="blue"
            title="Nothing to show yet"
            action={
              <Link to="/app/uploads" className={buttonClasses('primary')}>
                Upload a statement
              </Link>
            }
          >
            Upload a CSV bank statement and your income, spending and trends will appear here.
          </EmptyState>
        </Card>
      </section>
    );
  }

  const rangeText =
    range?.from && range.to
      ? `${formatDate(range.from)} – ${formatDate(range.to)}`
      : `${formatDate(bounds.data.earliest ?? latest)} – ${formatDate(latest)}`;

  return (
    <section>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        {header}
        <div>
          <div role="group" aria-label="Date range" className="flex flex-wrap gap-2">
            {RANGE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={preset === p.id}
                onClick={() => setPreset(p.id)}
                className={cn(
                  'h-9 rounded-full border px-3.5 text-sm font-semibold transition-colors',
                  preset === p.id
                    ? 'border-kavo-navy bg-kavo-navy text-white'
                    : 'border-kavo-border bg-white text-kavo-ink hover:bg-kavo-bg',
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-sm text-kavo-gray lg:text-right">{rangeText}</p>
        </div>
      </div>

      <div className="mt-5">
        <Section query={insights} label="insights" skeleton={<Skeleton className="h-9 w-full" />}>
          {(data) => <InsightStrip insights={data} />}
        </Section>
      </div>

      <Card className="mt-5">
        <Section
          query={summary}
          label="your totals"
          skeleton={<Skeleton className="h-32 w-full" />}
        >
          {(s) => (
            <div>
              <p className="text-sm font-semibold text-kavo-gray">Net for this period</p>
              <CurrencyText
                amountMinor={s.netMinor}
                hidden={hidden}
                className="mt-1 text-3xl font-extrabold"
              />
              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <Tile label="Income">
                  <CurrencyText amountMinor={s.totalIncomeMinor} hidden={hidden} />
                </Tile>
                <Tile label="Spending">
                  <CurrencyText amountMinor={s.totalExpenseMinor} hidden={hidden} />
                </Tile>
                <Tile label="Transactions">
                  <span className="num inline-flex items-center gap-1.5">
                    <Receipt aria-hidden="true" className="h-5 w-5 text-kavo-navy-soft" />
                    {s.count}
                  </span>
                </Tile>
              </div>
              {s.transferNetMinor !== 0 && (
                <p className="mt-3 flex items-start gap-2 text-sm text-kavo-gray">
                  <ArrowLeftRight aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Transfers between your own accounts
                    {hidden
                      ? ''
                      : ` (${formatInr(s.transferNetMinor)} ${s.transferNetMinor < 0 ? 'moved out' : 'moved in'} overall)`}{' '}
                    aren’t counted as income or spending.
                  </span>
                </p>
              )}
            </div>
          )}
        </Section>
      </Card>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="text-base font-bold text-kavo-navy">Spending by category</h2>
          <div className="mt-4">
            <Section
              query={categories}
              label="spending by category"
              skeleton={<Skeleton className="h-48 w-full" />}
            >
              {(data) =>
                data.length === 0 ? (
                  <p className="text-sm text-kavo-gray">No spending in this period.</p>
                ) : hidden ? (
                  <p className="text-sm text-kavo-gray">Amounts are hidden.</p>
                ) : (
                  <CategoryBars data={data} />
                )
              }
            </Section>
          </div>
        </Card>
        <Card>
          <h2 className="text-base font-bold text-kavo-navy">Last 6 months</h2>
          <div className="mt-4">
            <Section
              query={trend}
              label="the trend"
              skeleton={<Skeleton className="h-56 w-full" />}
            >
              {(data) =>
                hidden ? (
                  <p className="text-sm text-kavo-gray">Amounts are hidden.</p>
                ) : (
                  <TrendChart data={data} />
                )
              }
            </Section>
          </div>
        </Card>
      </div>
    </section>
  );
}
