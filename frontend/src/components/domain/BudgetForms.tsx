import {
  BUDGET_CATEGORIES,
  type BudgetView,
  paiseToRupeesText,
  rupeesTextToPaise,
} from '@kavo/shared';
import { type FormEvent, useId, useState } from 'react';

import { useCreateBudget, useDeleteBudget, useUpdateBudget } from '../../features/budgets/api';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { SelectField } from '../ui/SelectField';
import { TextField } from '../ui/TextField';

/** Add a monthly limit for a category that has none yet. */
export function AddBudgetForm({ taken }: { taken: readonly string[] }) {
  const create = useCreateBudget();
  const available = BUDGET_CATEGORIES.filter((c) => !taken.includes(c));
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState('');
  const [errors, setErrors] = useState<{ category?: string; limit?: string }>({});

  if (available.length === 0) {
    return <p className="text-sm text-kavo-gray">Every category already has a budget.</p>;
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const paise = rupeesTextToPaise(limit);
    const next = {
      ...(category ? {} : { category: 'Choose a category' }),
      ...(paise === null ? { limit: 'Enter a monthly limit like 8,000' } : {}),
    };
    setErrors(next);
    if (Object.keys(next).length > 0 || paise === null) return;
    create.mutate(
      { category: category as (typeof BUDGET_CATEGORIES)[number], limitMinor: paise },
      {
        onSuccess: () => {
          setCategory('');
          setLimit('');
        },
      },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-start">
        <SelectField
          label="Category"
          value={category}
          error={errors.category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">Choose a category</option>
          {available.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </SelectField>
        <TextField
          label="Monthly limit (₹)"
          inputMode="decimal"
          autoComplete="off"
          placeholder="8,000"
          value={limit}
          error={errors.limit}
          onChange={(event) => setLimit(event.target.value)}
        />
        <Button type="submit" size="lg" loading={create.isPending} className="sm:mt-7">
          Add budget
        </Button>
      </div>
      {create.isError && (
        <Alert tone="error" title="We couldn’t add that budget">
          {create.error.message}
        </Alert>
      )}
    </form>
  );
}

export function EditBudgetDialog({ budget, onClose }: { budget: BudgetView; onClose: () => void }) {
  const update = useUpdateBudget();
  const [limit, setLimit] = useState(paiseToRupeesText(budget.limitMinor));
  const [error, setError] = useState<string>();
  const formId = useId();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const paise = rupeesTextToPaise(limit);
    if (paise === null) {
      setError('Enter a monthly limit like 8,000');
      return;
    }
    update.mutate({ id: budget.id, body: { limitMinor: paise } }, { onSuccess: onClose });
  };

  return (
    <Modal
      title={`${budget.category} budget`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={update.isPending}>
            Save limit
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <TextField
          label="Monthly limit (₹)"
          inputMode="decimal"
          autoComplete="off"
          value={limit}
          error={error}
          data-autofocus
          onChange={(event) => setLimit(event.target.value)}
        />
        {update.isError && (
          <Alert tone="error" title="We couldn’t save that">
            {update.error.message}
          </Alert>
        )}
      </form>
    </Modal>
  );
}

export function DeleteBudgetDialog({
  budget,
  onClose,
}: {
  budget: BudgetView;
  onClose: () => void;
}) {
  const remove = useDeleteBudget();
  return (
    <Modal
      title={`Delete the ${budget.category} budget?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} data-autofocus>
            Keep it
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => remove.mutate(budget.id, { onSuccess: onClose })}
          >
            Delete
          </Button>
        </>
      }
    >
      <p className="text-sm text-kavo-gray">
        Your transactions stay as they are; only the limit is removed. You can pause a budget
        instead if you may want it back.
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
