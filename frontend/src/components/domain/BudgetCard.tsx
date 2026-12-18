import type { BudgetStatus } from '@kavo/shared';
import { CircleHelp, History, Pause, Pencil, Trash2, TrendingUp } from 'lucide-react';

import { SEVERITY_DISPLAY, UNRATED_BAR } from '../../features/budgets/severity';
import { cn } from '../../lib/cn';
import { formatInr } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

/**
 * §8.2 budget card: limit, spent, a progress bar whose label and colour come
 * from the D5 rating, and a "will exceed" hint. Every figure is from the server.
 */
export function BudgetCard({
  budget,
  hidden,
  onEdit,
  onPause,
  onDelete,
}: {
  budget: BudgetStatus;
  hidden: boolean;
  onEdit: () => void;
  onPause: () => void;
  onDelete: () => void;
}) {
  const display = budget.severity ? SEVERITY_DISPLAY[budget.severity.label] : null;
  const Icon = display?.icon ?? CircleHelp;
  const over = budget.remainingMinor < 0;

  return (
    <li className="rounded-card border border-kavo-border bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-base font-bold text-kavo-navy">{budget.category}</h3>
        <Badge
          tone={display?.tone ?? 'neutral'}
          icon={<Icon aria-hidden="true" className="h-3.5 w-3.5" />}
        >
          {display?.text ?? 'Not rated yet'}
        </Badge>
      </div>

      <p className="num mt-3 text-sm text-kavo-gray">
        {hidden ? (
          <span>{budget.pct}% used</span>
        ) : (
          <>
            <span className="text-lg font-extrabold text-kavo-navy">
              {formatInr(budget.spentMinor)}
            </span>{' '}
            of {formatInr(budget.limitMinor)} · {budget.pct}% used
          </>
        )}
      </p>

      <div
        role="progressbar"
        aria-label={`${budget.category} budget used`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(budget.pct, 100)}
        aria-valuetext={`${budget.pct}% used${display ? `, ${display.text}` : ''}`}
        className="mt-2 h-2.5 rounded-full bg-slate-100"
      >
        <div
          className={cn('h-2.5 rounded-full', display?.bar ?? UNRATED_BAR)}
          style={{ width: `${Math.min(budget.pct, 100)}%` }}
        />
      </div>

      <div className="mt-2 space-y-1 text-sm">
        {!hidden && (
          <p className={cn('font-semibold', over ? 'text-kavo-coral-ink' : 'text-kavo-ink')}>
            {over
              ? `${formatInr(budget.remainingMinor)} over the limit`
              : `${formatInr(budget.remainingMinor)} left`}
          </p>
        )}
        {budget.severity?.willExceed && budget.severity.label !== 'over' && (
          <p className="flex items-center gap-1.5 font-semibold text-kavo-amber-ink">
            <TrendingUp aria-hidden="true" className="h-4 w-4" />
            Likely to go over this month
          </p>
        )}
        {budget.stale && (
          <p className="flex items-center gap-1.5 text-kavo-gray">
            <History aria-hidden="true" className="h-4 w-4" />
            Earlier rating — we couldn’t refresh it just now
          </p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-1">
        <Button variant="ghost" className="h-9 px-3" onClick={onEdit}>
          <Pencil aria-hidden="true" className="h-4 w-4" />
          Edit limit
        </Button>
        <Button variant="ghost" className="h-9 px-3" onClick={onPause}>
          <Pause aria-hidden="true" className="h-4 w-4" />
          Pause
        </Button>
        <Button variant="ghost" className="h-9 px-3 text-kavo-coral-ink" onClick={onDelete}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          Delete
        </Button>
      </div>
    </li>
  );
}
