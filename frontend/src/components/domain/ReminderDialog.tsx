import { type FormEvent, useId, useState } from 'react';

import { useUpdateTransaction } from '../../features/transactions/api';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** The same day one month later, as `YYYY-MM-DD` — a starting suggestion only. */
function nextMonth(isoDate: string): string {
  const d = new Date(isoDate);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.toISOString().slice(0, 10);
}

/**
 * §8.2 reminders: flag a transaction as a monthly bill with its next due date,
 * change the date, or stop reminding. Kavo rolls the date forward each month.
 */
export function ReminderDialog({
  txn,
  onClose,
}: {
  txn: {
    id: string;
    description: string;
    date: string;
    isRecurringFlag: boolean;
    recurringDueDate: string | null;
  };
  onClose: () => void;
}) {
  const update = useUpdateTransaction();
  const [due, setDue] = useState(
    txn.recurringDueDate ? txn.recurringDueDate.slice(0, 10) : nextMonth(txn.date),
  );
  const [error, setError] = useState<string>();
  const formId = useId();
  const inputId = useId();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!due) {
      setError('Choose the date this bill is next due');
      return;
    }
    update.mutate(
      { id: txn.id, body: { isRecurringFlag: true, recurringDueDate: due } },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal
      title={txn.isRecurringFlag ? 'Edit reminder' : 'Remind me about this bill'}
      onClose={onClose}
      footer={
        <>
          {txn.isRecurringFlag && (
            <Button
              variant="ghost"
              className="text-kavo-coral-ink sm:mr-auto"
              loading={update.isPending}
              onClick={() =>
                update.mutate(
                  { id: txn.id, body: { isRecurringFlag: false } },
                  { onSuccess: onClose },
                )
              }
            >
              Stop reminding me
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={update.isPending}>
            Save reminder
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <p className="break-words text-sm font-semibold text-kavo-ink">{txn.description}</p>
        <div>
          <label htmlFor={inputId} className="block text-sm font-semibold text-kavo-ink">
            Next due date
          </label>
          <p className="text-sm text-kavo-gray">It repeats every month on the same day.</p>
          <input
            id={inputId}
            type="date"
            value={due}
            data-autofocus
            aria-invalid={error ? true : undefined}
            onChange={(event) => setDue(event.target.value)}
            className="mt-1.5 block h-11 w-full rounded-input border border-kavo-border bg-white px-3.5 text-base text-kavo-ink focus:border-kavo-blue-ink focus:outline-none focus:ring-4 focus:ring-kavo-blue/15"
          />
          {error && (
            <p role="alert" className="mt-1.5 text-sm font-semibold text-kavo-coral-ink">
              {error}
            </p>
          )}
        </div>
        {update.isError && (
          <Alert tone="error" title="We couldn’t save that">
            {update.error.message}
          </Alert>
        )}
      </form>
    </Modal>
  );
}
