import { paiseToRupeesText, rupeesTextToPaise, type TransactionView } from '@kavo/shared';
import { type FormEvent, useId, useState } from 'react';

import { useDeleteTransaction, useUpdateTransaction } from '../../features/transactions/api';
import { cn } from '../../lib/cn';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { TextField } from '../ui/TextField';

/**
 * Amount editor. The person types an unsigned rupee amount and picks the
 * direction; it is turned into signed integer paise by the shared parser
 * (string and integer operations only), then validated again by the server.
 */
export function EditAmountDialog({ txn, onClose }: { txn: TransactionView; onClose: () => void }) {
  const update = useUpdateTransaction();
  const [text, setText] = useState(paiseToRupeesText(txn.amountMinor));
  const [direction, setDirection] = useState<'in' | 'out'>(txn.amountMinor > 0 ? 'in' : 'out');
  const [error, setError] = useState<string>();
  const formId = useId();
  const name = useId();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const paise = rupeesTextToPaise(text);
    if (paise === null) {
      setError('Enter an amount like 1,250.50');
      return;
    }
    setError(undefined);
    update.mutate(
      { id: txn.id, body: { amountMinor: direction === 'in' ? paise : -paise } },
      { onSuccess: onClose },
    );
  };

  return (
    <Modal
      title="Edit amount"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={update.isPending}>
            Save amount
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-5">
        <p className="break-words text-sm text-kavo-gray">{txn.description}</p>
        <TextField
          label="Amount (₹)"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          error={error}
          data-autofocus
          onChange={(event) => setText(event.target.value)}
        />
        <fieldset>
          <legend className="text-sm font-semibold text-kavo-ink">Direction</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {(
              [
                ['in', 'Money in'],
                ['out', 'Money out'],
              ] as const
            ).map(([value, label]) => (
              <label
                key={value}
                className={cn(
                  'flex cursor-pointer items-center gap-2 rounded-input border p-3 text-sm font-semibold text-kavo-ink',
                  direction === value
                    ? 'border-kavo-blue-ink ring-1 ring-kavo-blue-ink'
                    : 'border-kavo-border',
                )}
              >
                <input
                  type="radio"
                  name={name}
                  checked={direction === value}
                  onChange={() => setDirection(value)}
                  className="h-4 w-4 accent-kavo-blue-ink"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        {update.isError && (
          <Alert tone="error" title="We couldn’t save that">
            {update.error.message}
          </Alert>
        )}
      </form>
    </Modal>
  );
}

/** §8.2 delete with confirmation. */
export function DeleteTransactionDialog({
  txn,
  onClose,
}: {
  txn: TransactionView;
  onClose: () => void;
}) {
  const remove = useDeleteTransaction();
  return (
    <Modal
      title="Delete this transaction?"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-autofocus>
            Keep it
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => remove.mutate(txn.id, { onSuccess: onClose })}
          >
            Delete
          </Button>
        </>
      }
    >
      <p className="break-words text-sm font-semibold text-kavo-ink">{txn.description}</p>
      <p className="mt-2 text-sm text-kavo-gray">
        It will be removed from your totals. If you upload a statement that contains it again, it
        will be added back.
      </p>
      {remove.isError && (
        <div className="mt-4">
          <Alert tone="error" title="We couldn’t delete it">
            {remove.error.message}
          </Alert>
        </div>
      )}
    </Modal>
  );
}
