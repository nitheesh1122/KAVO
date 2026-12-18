import type { ReminderPriority, ReminderView } from '@kavo/shared';
import { BellRing, CalendarClock, CheckCircle2, Pencil } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ReminderDialog } from '../../components/domain/ReminderDialog';
import { Alert } from '../../components/ui/Alert';
import { Badge, type BadgeTone } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { Card } from '../../components/ui/Card';
import { CurrencyText } from '../../components/ui/CurrencyText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useSession } from '../../features/auth/sessionContext';
import { useReminders } from '../../features/reminders/api';
import { formatDate } from '../../lib/format';

const PRIORITY: Record<ReminderPriority, { text: string; tone: BadgeTone }> = {
  high: { text: 'Needs attention', tone: 'danger' },
  medium: { text: 'Coming up', tone: 'warning' },
  low: { text: 'No rush', tone: 'neutral' },
};

function dueText(days: number): string {
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

function ReminderRow({
  reminder,
  hidden,
  onEdit,
}: {
  reminder: ReminderView;
  hidden: boolean;
  onEdit: () => void;
}) {
  return (
    <li className="flex flex-wrap items-start gap-3 px-4 py-4 sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold text-kavo-ink sm:text-base">
          {reminder.description}
        </p>
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-kavo-gray">
          <CalendarClock aria-hidden="true" className="h-4 w-4" />
          {dueText(reminder.daysUntilDue)} · {formatDate(reminder.nextDueDate)}
        </p>
        <div className="mt-1.5 flex flex-wrap gap-2">
          {reminder.paidThisCycle && (
            <Badge
              tone="success"
              icon={<CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />}
            >
              Paid this month
            </Badge>
          )}
          {reminder.priority && (
            <Badge tone={PRIORITY[reminder.priority].tone}>
              {PRIORITY[reminder.priority].text}
            </Badge>
          )}
        </div>
      </div>
      <div className="flex flex-col items-end gap-2">
        <CurrencyText amountMinor={reminder.amountMinor} hidden={hidden} className="text-sm" />
        <Button variant="ghost" className="h-9 px-3" onClick={onEdit}>
          <Pencil aria-hidden="true" className="h-4 w-4" />
          Edit
        </Button>
      </div>
    </li>
  );
}

/** §8.2 Reminders: "Due soon" (D6-surfaced) and "All reminders". */
export function RemindersPage() {
  const { me } = useSession();
  const hidden = me?.prefs.hideAmounts ?? false;
  const reminders = useReminders();
  const [editing, setEditing] = useState<ReminderView | null>(null);

  const list = (items: ReminderView[], label: string) => (
    <ul
      aria-label={label}
      className="divide-y divide-kavo-border overflow-hidden rounded-card border border-kavo-border bg-white"
    >
      {items.map((r) => (
        <ReminderRow
          key={r.transactionId}
          reminder={r}
          hidden={hidden}
          onEdit={() => setEditing(r)}
        />
      ))}
    </ul>
  );

  let body;
  if (reminders.isPending) {
    body = (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading your reminders</span>
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  } else if (reminders.isError) {
    body = (
      <div className="space-y-3">
        <Alert tone="error" title="We couldn’t load your reminders">
          {reminders.error.message}
        </Alert>
        <Button variant="secondary" onClick={() => void reminders.refetch()}>
          Try again
        </Button>
      </div>
    );
  } else if (reminders.data.all.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={BellRing}
          tone="amber"
          title="No reminders yet"
          action={
            <Link to="/app/transactions" className={buttonClasses('primary')}>
              Go to transactions
            </Link>
          }
        >
          Find a bill you pay every month — rent, a phone plan, an EMI — and choose “Remind me”.
        </EmptyState>
      </Card>
    );
  } else {
    const { dueSoon, all, degraded } = reminders.data;
    body = (
      <div className="space-y-8">
        <section aria-labelledby="due-soon">
          <h2 id="due-soon" className="text-base font-bold text-kavo-navy">
            Due soon
          </h2>
          <div className="mt-3">
            {degraded ? (
              <Alert tone="warning" title="We can’t pick out what’s due soon right now">
                Every reminder is still listed below with its due date.
              </Alert>
            ) : dueSoon.length === 0 ? (
              <p className="rounded-card border border-kavo-border bg-white px-4 py-4 text-sm text-kavo-gray">
                Nothing needs your attention right now.
              </p>
            ) : (
              list(dueSoon, 'Due soon')
            )}
          </div>
        </section>
        <section aria-labelledby="all-reminders">
          <h2 id="all-reminders" className="text-base font-bold text-kavo-navy">
            All reminders
          </h2>
          <div className="mt-3">{list(all, 'All reminders')}</div>
        </section>
      </div>
    );
  }

  return (
    <section>
      <h1 className="text-xl font-extrabold text-kavo-navy">Reminders</h1>
      <p className="mt-1 text-sm text-kavo-gray">Monthly bills you asked Kavo to keep an eye on.</p>
      <div className="mt-6">{body}</div>

      {editing && (
        <ReminderDialog
          txn={{
            id: editing.transactionId,
            description: editing.description,
            date: editing.nextDueDate,
            isRecurringFlag: true,
            recurringDueDate: editing.nextDueDate,
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
