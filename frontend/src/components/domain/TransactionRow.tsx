import type { Category, TransactionView } from '@kavo/shared';
import { BellRing, Check, ClipboardCheck, Copy, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import {
  useDismissReview,
  useResolveReview,
  useUpdateTransaction,
} from '../../features/transactions/api';
import { formatDate } from '../../lib/format';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { CurrencyText } from '../ui/CurrencyText';
import { CategoryBadge } from './CategoryBadge';
import { CategorySelect } from './CategorySelect';
import { ReminderDialog } from './ReminderDialog';
import { DeleteTransactionDialog, EditAmountDialog } from './TransactionDialogs';

type Dialog = 'amount' | 'delete' | 'reminder' | null;

/**
 * One transaction (§8.2): date · description · category badge with source and
 * review marker · amount with direction. Inline category edit, review
 * suggestions, amount edit and delete.
 */
export function TransactionRow({
  txn,
  hideAmounts,
  onCategoryChosen,
}: {
  txn: TransactionView;
  hideAmounts: boolean;
  /** Called after the user sets a category, so the page can offer "apply to similar". */
  onCategoryChosen: (txn: TransactionView, category: string) => void;
}) {
  const update = useUpdateTransaction();
  const resolve = useResolveReview();
  const dismiss = useDismissReview();
  const [dialog, setDialog] = useState<Dialog>(null);

  const busy = update.isPending || resolve.isPending || dismiss.isPending;
  const error = update.error ?? resolve.error ?? dismiss.error;
  const suggestions = (txn.review?.candidates ?? []).filter((c) => c.value !== txn.category);

  const chooseCategory = (category: Category) => {
    const onSuccess = () => onCategoryChosen(txn, category);
    if (txn.review) resolve.mutate({ id: txn.review.id, value: category }, { onSuccess });
    else update.mutate({ id: txn.id, body: { category } }, { onSuccess });
  };

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-kavo-gray">{formatDate(txn.date)}</p>
          <p className="break-words text-sm font-semibold text-kavo-ink sm:text-base">
            {txn.description}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <CategoryBadge category={txn.category} source={txn.categorySource} />
            {txn.reviewStatus === 'pending' && (
              <Badge
                tone="warning"
                icon={<ClipboardCheck aria-hidden="true" className="h-3.5 w-3.5" />}
              >
                Needs review
              </Badge>
            )}
            {txn.kind === 'transfer' && <Badge tone="info">Transfer</Badge>}
            {txn.isRecurringFlag && txn.recurringDueDate && (
              <Badge tone="info" icon={<BellRing aria-hidden="true" className="h-3.5 w-3.5" />}>
                Monthly bill
              </Badge>
            )}
          </div>
        </div>
        <CurrencyText amountMinor={txn.amountMinor} hidden={hideAmounts} className="shrink-0" />
      </div>

      {txn.duplicateOf && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-input bg-kavo-amber-tint px-3 py-2">
          <Copy aria-hidden="true" className="h-4 w-4 shrink-0 text-kavo-amber-ink" />
          <span className="min-w-0 flex-1 text-sm text-kavo-amber-ink">
            <span className="font-semibold">Possible duplicate</span> of
            {txn.duplicateOf.description ? ` “${txn.duplicateOf.description}”` : ' an earlier row'}
            {txn.duplicateOf.date ? ` on ${formatDate(txn.duplicateOf.date)}` : ''}.
          </span>
          <Button
            variant="secondary"
            className="h-8 px-3"
            disabled={busy}
            onClick={() =>
              txn.duplicateOf && resolve.mutate({ id: txn.duplicateOf.reviewId, value: 'keep' })
            }
          >
            Keep both
          </Button>
          <Button
            variant="ghost"
            className="h-8 px-3 text-kavo-coral-ink"
            disabled={busy}
            onClick={() =>
              txn.duplicateOf && resolve.mutate({ id: txn.duplicateOf.reviewId, value: 'delete' })
            }
          >
            Delete this one
          </Button>
        </div>
      )}

      {txn.review && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-input bg-kavo-amber-tint px-3 py-2">
          <span className="text-sm font-semibold text-kavo-amber-ink">
            {suggestions.length > 0 ? 'Is it…' : 'Is this category right?'}
          </span>
          {suggestions.map((c) => (
            <Button
              key={c.value}
              variant="secondary"
              className="h-8 px-3"
              disabled={busy}
              onClick={() => chooseCategory(c.value as Category)}
            >
              {c.value}
            </Button>
          ))}
          <Button
            variant="ghost"
            className="h-8 px-3"
            disabled={busy}
            onClick={() => txn.review && dismiss.mutate(txn.review.id)}
          >
            <Check aria-hidden="true" className="h-4 w-4" />
            {txn.category} is right
          </Button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CategorySelect
          label={`Category for ${txn.description}`}
          value={txn.category}
          disabled={busy}
          onChange={chooseCategory}
          className="min-w-[11rem]"
        />
        <Button variant="ghost" className="h-9 px-3" onClick={() => setDialog('amount')}>
          <Pencil aria-hidden="true" className="h-4 w-4" />
          Edit amount
        </Button>
        <Button variant="ghost" className="h-9 px-3" onClick={() => setDialog('reminder')}>
          <BellRing aria-hidden="true" className="h-4 w-4" />
          {txn.isRecurringFlag ? 'Edit reminder' : 'Remind me'}
        </Button>
        <Button
          variant="ghost"
          className="h-9 px-3 text-kavo-coral-ink"
          onClick={() => setDialog('delete')}
        >
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          Delete
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-kavo-coral-ink">
          {error.message}
        </p>
      )}

      {dialog === 'amount' && <EditAmountDialog txn={txn} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteTransactionDialog txn={txn} onClose={() => setDialog(null)} />}
      {dialog === 'reminder' && <ReminderDialog txn={txn} onClose={() => setDialog(null)} />}
    </li>
  );
}
