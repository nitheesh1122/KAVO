import {
  type ColumnMapping,
  columnMappingSchema,
  DATE_ORDERS,
  type DateOrder,
  type MappingField,
  type UploadBatchView,
} from '@kavo/shared';
import { type FormEvent, useId, useState } from 'react';

import { useConfirmMapping } from '../../features/uploads/api';
import { CONFIRMATION_COPY } from '../../features/uploads/copy';
import { cn } from '../../lib/cn';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/SelectField';

type Shape = 'single' | 'split';
type Choice = Partial<Record<MappingField, string>>;

const DATE_EXAMPLES: Record<DateOrder, string> = {
  'DD/MM/YYYY': 'Day first — 03/04/2026 is 3 April',
  'MM/DD/YYYY': 'Month first — 03/04/2026 is March 4',
};

/** The first non-empty value of each column in the preview, to show beside its name. */
function examplesByHeader(batch: UploadBatchView): Map<string, string> {
  const examples = new Map<string, string>();
  batch.headers.forEach((header, i) => {
    const value = (batch.preview ?? []).map((row) => row[i]?.trim()).find(Boolean);
    if (value) examples.set(header, value.length > 28 ? `${value.slice(0, 27)}…` : value);
  });
  return examples;
}

function RadioCard({
  name,
  checked,
  onChange,
  title,
  text,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  title: string;
  text: string;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer gap-3 rounded-input border p-3',
        checked
          ? 'border-kavo-blue-ink bg-white ring-1 ring-kavo-blue-ink'
          : 'border-kavo-border bg-white hover:border-slate-300',
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="mt-1 h-4 w-4 accent-kavo-blue-ink"
      />
      <span>
        <span className="block text-sm font-semibold text-kavo-ink">{title}</span>
        <span className="block text-sm text-kavo-gray">{text}</span>
      </span>
    </label>
  );
}

/**
 * §8.2 needs_confirmation, kept to the few questions that matter: which column
 * holds the date, the description and the amount (one column, or money in and
 * out), plus the date order only when the file can't prove it. Each option shows
 * an example from the user's own file. The shared schema checks the answer
 * before it is sent; the server checks it again.
 */
export function MappingForm({ batch }: { batch: UploadBatchView }) {
  const confirm = useConfirmMapping(batch.id);
  const suggested = batch.columnMapping as Choice;
  const [shape, setShape] = useState<Shape>(
    suggested.debit || suggested.credit ? 'split' : 'single',
  );
  const [values, setValues] = useState<Choice>(suggested);
  const [hasDrCr, setHasDrCr] = useState(Boolean(suggested.drCr));
  const [dateFormat, setDateFormat] = useState<DateOrder | ''>(batch.dateFormat ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const shapeName = useId();
  const dateName = useId();

  const needsDate = batch.confirmationReasons.some((r) => r.startsWith('DATE_'));
  const onlyDates = needsDate && batch.confirmationReasons.every((r) => r.startsWith('DATE_'));
  const [showColumns, setShowColumns] = useState(!onlyDates);
  const examples = examplesByHeader(batch);

  const fields: MappingField[] =
    shape === 'single'
      ? ['date', 'description', 'amount', ...(hasDrCr ? (['drCr'] as const) : [])]
      : ['date', 'description', 'debit', 'credit'];

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const mapping: Record<string, string> = {};
    const next: Record<string, string> = {};
    for (const field of fields) {
      const column = values[field];
      if (column) mapping[field] = column;
      else next[field] = 'Choose a column';
    }
    const parsed = columnMappingSchema.safeParse(mapping);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        next[String(issue.path[0] ?? 'date')] ??= issue.message;
      }
    }
    if (needsDate && !dateFormat) next.dateFormat = 'Choose how dates are written';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) {
      if (Object.keys(next).some((k) => k !== 'dateFormat')) setShowColumns(true);
      return;
    }
    confirm.mutate({
      mapping: parsed.data as ColumnMapping,
      ...(dateFormat ? { dateFormat } : {}),
    });
  };

  const select = (field: MappingField, label: string) => (
    <SelectField
      key={field}
      label={label}
      value={values[field] ?? ''}
      error={errors[field]}
      onChange={(event) => setValues((v) => ({ ...v, [field]: event.target.value }))}
    >
      <option value="">Choose a column</option>
      {batch.headers.map((header) => (
        <option key={header} value={header}>
          {examples.has(header) ? `${header} — e.g. ${examples.get(header)}` : header}
        </option>
      ))}
    </SelectField>
  );

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      {batch.confirmationReasons.map((reason) => (
        <Alert key={reason} tone="info">
          {CONFIRMATION_COPY[reason] ?? 'Please check how this file should be read.'}
        </Alert>
      ))}

      {showColumns ? (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {select('date', 'Date column')}
            {select('description', 'Description column')}
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-kavo-ink">Amounts are in…</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <RadioCard
                name={shapeName}
                checked={shape === 'single'}
                onChange={() => setShape('single')}
                title="One Amount column"
                text="Money out has a minus sign, or a DR/CR column says which way"
              />
              <RadioCard
                name={shapeName}
                checked={shape === 'split'}
                onChange={() => setShape('split')}
                title="Separate Money in and Money out columns"
                text="Often called Credit and Debit, or Deposit and Withdrawal"
              />
            </div>
          </fieldset>

          {shape === 'single' ? (
            <div className="space-y-4">
              {select('amount', 'Amount column')}
              <label className="flex cursor-pointer items-start gap-2 text-sm text-kavo-ink">
                <input
                  type="checkbox"
                  checked={hasDrCr}
                  onChange={(event) => setHasDrCr(event.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-kavo-blue-ink"
                />
                My bank writes DR or CR in a separate column instead of using minus signs
              </label>
              {hasDrCr && select('drCr', 'DR/CR column')}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {select('credit', 'Money in column')}
              {select('debit', 'Money out column')}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-kavo-gray">
          We found your columns.{' '}
          <button
            type="button"
            onClick={() => setShowColumns(true)}
            className="font-semibold text-kavo-blue-ink underline-offset-2 hover:underline"
          >
            Change them
          </button>
        </p>
      )}

      {needsDate && (
        <fieldset aria-describedby={errors.dateFormat ? `${dateName}-error` : undefined}>
          <legend className="text-sm font-semibold text-kavo-ink">How are dates written?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {DATE_ORDERS.map((order) => (
              <RadioCard
                key={order}
                name={dateName}
                checked={dateFormat === order}
                onChange={() => setDateFormat(order)}
                title={order}
                text={DATE_EXAMPLES[order]}
              />
            ))}
          </div>
          {errors.dateFormat && (
            <p
              id={`${dateName}-error`}
              role="alert"
              className="mt-1.5 text-sm font-semibold text-kavo-coral-ink"
            >
              {errors.dateFormat}
            </p>
          )}
        </fieldset>
      )}

      {confirm.isError && (
        <Alert tone="error" title="We couldn’t continue">
          {confirm.error.message}
        </Alert>
      )}

      <Button type="submit" size="lg" loading={confirm.isPending} className="w-full sm:w-auto">
        Continue import
      </Button>
    </form>
  );
}
