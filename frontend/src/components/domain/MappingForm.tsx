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
import { CONFIRMATION_COPY, FIELD_LABELS } from '../../features/uploads/copy';
import { cn } from '../../lib/cn';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { SelectField } from '../ui/SelectField';

type Shape = 'single' | 'split';

const SHAPE_FIELDS: Record<Shape, MappingField[]> = {
  single: ['date', 'description', 'amount', 'drCr', 'balance'],
  split: ['date', 'description', 'debit', 'credit', 'balance'],
};
const OPTIONAL: ReadonlySet<MappingField> = new Set(['drCr', 'balance']);

const DATE_EXAMPLES: Record<DateOrder, string> = {
  'DD/MM/YYYY': 'Day first — 03/04/2026 is 3 April',
  'MM/DD/YYYY': 'Month first — 03/04/2026 is March 4',
};

/**
 * §8.2 needs_confirmation: editable column choices (pre-filled with any
 * suggestion) plus the date order when the file can't prove it. The shared
 * schema checks the mapping before it is sent; the server checks it again.
 */
export function MappingForm({ batch }: { batch: UploadBatchView }) {
  const confirm = useConfirmMapping(batch.id);
  const suggested = batch.columnMapping as Partial<Record<MappingField, string>>;
  const [shape, setShape] = useState<Shape>(
    suggested.debit || suggested.credit ? 'split' : 'single',
  );
  const [values, setValues] = useState<Partial<Record<MappingField, string>>>(suggested);
  const [dateFormat, setDateFormat] = useState<DateOrder | ''>(batch.dateFormat ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const shapeName = useId();
  const dateName = useId();

  const needsDate = batch.confirmationReasons.some((r) => r.startsWith('DATE_'));
  const preview = batch.preview ?? [];

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const mapping: Record<string, string> = {};
    for (const field of SHAPE_FIELDS[shape]) {
      const column = values[field];
      if (column) mapping[field] = column;
    }
    const next: Record<string, string> = {};
    // Report every empty required choice at once; the schema's cross-field rules
    // only run once the basic fields are present.
    for (const field of SHAPE_FIELDS[shape]) {
      if (!OPTIONAL.has(field) && !mapping[field]) next[field] = 'Choose a column';
    }
    const parsed = columnMappingSchema.safeParse(mapping);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const path = String(issue.path[0] ?? 'form');
        next[path] ??= issue.code === 'invalid_type' ? 'Choose a column' : issue.message;
      }
    }
    if (needsDate && !dateFormat) next.dateFormat = 'Choose how dates are written';
    setErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success) return;

    confirm.mutate({
      mapping: parsed.data as ColumnMapping,
      ...(dateFormat ? { dateFormat } : {}),
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-6">
      <div className="space-y-2">
        {batch.confirmationReasons.map((reason) => (
          <Alert key={reason} tone="info">
            {CONFIRMATION_COPY[reason] ?? 'Please check how this file should be read.'}
          </Alert>
        ))}
      </div>

      {preview.length > 0 && (
        <section aria-labelledby="preview-title">
          <h3 id="preview-title" className="text-sm font-bold text-kavo-navy">
            The first rows of your file
          </h3>
          <div
            className="mt-2 overflow-x-auto rounded-input border border-kavo-border"
            tabIndex={0}
            role="region"
            aria-label="File preview (scrolls sideways)"
          >
            <table className="min-w-full text-left text-sm">
              <thead className="bg-kavo-bg text-kavo-ink">
                <tr>
                  {batch.headers.map((header) => (
                    <th
                      key={header}
                      scope="col"
                      className="whitespace-nowrap px-3 py-2 font-semibold"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 5).map((row, i) => (
                  <tr key={i} className="border-t border-kavo-border">
                    {batch.headers.map((header, j) => (
                      <td
                        key={header}
                        className="max-w-[16rem] truncate whitespace-nowrap px-3 py-2 text-kavo-gray"
                      >
                        {row[j] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <fieldset>
        <legend className="text-sm font-bold text-kavo-navy">
          How does this file show amounts?
        </legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(
            [
              ['single', 'One amount column', 'Signed amounts, or amounts with a Dr/Cr column'],
              ['split', 'Separate money in / out', 'A debit column and a credit column'],
            ] as const
          ).map(([value, title, text]) => (
            <label
              key={value}
              className={cn(
                'flex cursor-pointer gap-3 rounded-input border p-3',
                shape === value
                  ? 'border-kavo-blue-ink bg-white ring-1 ring-kavo-blue-ink'
                  : 'border-kavo-border bg-white hover:border-slate-300',
              )}
            >
              <input
                type="radio"
                name={shapeName}
                value={value}
                checked={shape === value}
                onChange={() => setShape(value)}
                className="mt-1 h-4 w-4 accent-kavo-blue-ink"
              />
              <span>
                <span className="block text-sm font-semibold text-kavo-ink">{title}</span>
                <span className="block text-sm text-kavo-gray">{text}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        {SHAPE_FIELDS[shape].map((field) => {
          const { label, hint } = FIELD_LABELS[field];
          const optional = OPTIONAL.has(field);
          return (
            <SelectField
              key={field}
              label={optional ? `${label} (optional)` : label}
              hint={hint}
              value={values[field] ?? ''}
              error={errors[field]}
              onChange={(event) => setValues((v) => ({ ...v, [field]: event.target.value }))}
            >
              <option value="">{optional ? 'Not in this file' : 'Choose a column'}</option>
              {batch.headers.map((header) => (
                <option key={header} value={header}>
                  {header}
                </option>
              ))}
            </SelectField>
          );
        })}
      </div>

      {needsDate && (
        <fieldset aria-describedby={errors.dateFormat ? `${dateName}-error` : undefined}>
          <legend className="text-sm font-bold text-kavo-navy">How are dates written?</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {DATE_ORDERS.map((order) => (
              <label
                key={order}
                className={cn(
                  'flex cursor-pointer gap-3 rounded-input border p-3',
                  dateFormat === order
                    ? 'border-kavo-blue-ink bg-white ring-1 ring-kavo-blue-ink'
                    : 'border-kavo-border bg-white hover:border-slate-300',
                )}
              >
                <input
                  type="radio"
                  name={dateName}
                  value={order}
                  checked={dateFormat === order}
                  onChange={() => setDateFormat(order)}
                  className="mt-1 h-4 w-4 accent-kavo-blue-ink"
                />
                <span>
                  <span className="block text-sm font-semibold text-kavo-ink">{order}</span>
                  <span className="block text-sm text-kavo-gray">{DATE_EXAMPLES[order]}</span>
                </span>
              </label>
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
