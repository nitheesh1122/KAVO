import type { BudgetView } from '@kavo/shared';
import { PiggyBank, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { BudgetCard } from '../../components/domain/BudgetCard';
import {
  AddBudgetForm,
  DeleteBudgetDialog,
  EditBudgetDialog,
} from '../../components/domain/BudgetForms';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useSession } from '../../features/auth/sessionContext';
import { useBudgetStatus, useBudgets, useUpdateBudget } from '../../features/budgets/api';
import { formatInr, formatMonth } from '../../lib/format';

type Dialog = { kind: 'edit' | 'delete'; budget: BudgetView } | null;

/** §8.2 Budgets: one card per active budget, paused ones below, add/edit/delete. */
export function BudgetsPage() {
  const { me } = useSession();
  const hidden = me?.prefs.hideAmounts ?? false;
  const rules = useBudgets();
  const status = useBudgetStatus();
  const update = useUpdateBudget();
  const [dialog, setDialog] = useState<Dialog>(null);

  const loading = rules.isPending || status.isPending;
  const error = rules.error ?? status.error;
  const paused = (rules.data ?? []).filter((b) => !b.isActive);
  const taken = (rules.data ?? []).map((b) => b.category);

  let body;
  if (loading) {
    body = (
      <div role="status" className="grid gap-4 sm:grid-cols-2">
        <span className="sr-only">Loading your budgets</span>
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  } else if (error) {
    body = (
      <div className="space-y-3">
        <Alert tone="error" title="We couldn’t load your budgets">
          {error.message}
        </Alert>
        <Button
          variant="secondary"
          onClick={() => {
            void rules.refetch();
            void status.refetch();
          }}
        >
          Try again
        </Button>
      </div>
    );
  } else if (status.data && status.data.budgets.length > 0) {
    const s = status.data;
    body = (
      <div className="space-y-4">
        <p className="text-sm text-kavo-gray">
          {formatMonth(s.year, s.month, true)} · {s.daysElapsed} of {s.daysInMonth} days
        </p>
        {s.degraded && (
          <Alert tone="warning" title="Ratings are paused for now">
            We couldn’t rate your budgets just now. Where we have an earlier rating we show it;
            spending figures are always up to date.
          </Alert>
        )}
        <ul aria-label="Budgets" className="grid gap-4 sm:grid-cols-2">
          {s.budgets.map((b) => (
            <BudgetCard
              key={b.id}
              budget={b}
              hidden={hidden}
              onEdit={() => setDialog({ kind: 'edit', budget: b })}
              onDelete={() => setDialog({ kind: 'delete', budget: b })}
              onPause={() => update.mutate({ id: b.id, body: { isActive: false } })}
            />
          ))}
        </ul>
      </div>
    );
  } else if (paused.length === 0) {
    body = (
      <EmptyState icon={PiggyBank} tone="emerald" title="No budgets yet">
        Pick a category below and set a monthly limit. Kavo tells you how each one is going as the
        month goes on.
      </EmptyState>
    );
  }

  return (
    <section>
      <h1 className="text-xl font-extrabold text-kavo-navy">Budgets</h1>
      <p className="mt-1 text-sm text-kavo-gray">
        Monthly limits for the categories you care about. Categories without a budget aren’t shown.
      </p>

      <div className="mt-6">{body}</div>

      {paused.length > 0 && (
        <div className="mt-8">
          <h2 className="text-base font-bold text-kavo-navy">Paused</h2>
          <ul className="mt-3 divide-y divide-kavo-border rounded-card border border-kavo-border bg-white">
            {paused.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <span className="text-sm text-kavo-ink">
                  <span className="font-semibold">{b.category}</span>
                  {hidden ? '' : ` · ${formatInr(b.limitMinor)} a month`}
                </span>
                <span className="flex gap-1">
                  <Button
                    variant="ghost"
                    className="h-9 px-3"
                    onClick={() => update.mutate({ id: b.id, body: { isActive: true } })}
                  >
                    <Play aria-hidden="true" className="h-4 w-4" />
                    Resume
                  </Button>
                  <Button
                    variant="ghost"
                    className="h-9 px-3 text-kavo-coral-ink"
                    onClick={() => setDialog({ kind: 'delete', budget: b })}
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                    Delete
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {update.isError && (
        <div className="mt-4">
          <Alert tone="error" title="We couldn’t update that budget">
            {update.error.message}
          </Alert>
        </div>
      )}

      {!loading && !error && (
        <Card className="mt-8">
          <h2 className="text-base font-bold text-kavo-navy">Add a budget</h2>
          <div className="mt-4">
            <AddBudgetForm taken={taken} />
          </div>
        </Card>
      )}

      {dialog?.kind === 'edit' && (
        <EditBudgetDialog budget={dialog.budget} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === 'delete' && (
        <DeleteBudgetDialog budget={dialog.budget} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}
