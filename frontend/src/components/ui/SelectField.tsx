import { AlertCircle, ChevronDown } from 'lucide-react';
import { type ReactNode, type SelectHTMLAttributes, useId } from 'react';

import { cn } from '../../lib/cn';

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
}

/** Native select with a label, hint and inline error (text + icon, never colour alone). */
export function SelectField({
  label,
  error,
  hint,
  id,
  className,
  children,
  ...rest
}: SelectFieldProps) {
  const generated = useId();
  const selectId = id ?? generated;
  const describedBy =
    [error && `${selectId}-error`, hint && `${selectId}-hint`].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className={className}>
      <label htmlFor={selectId} className="block text-sm font-semibold text-kavo-ink">
        {label}
      </label>
      {hint && (
        <div id={`${selectId}-hint`} className="text-sm text-kavo-gray">
          {hint}
        </div>
      )}
      <div className="relative mt-1.5">
        <select
          id={selectId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'block h-11 w-full appearance-none rounded-input border bg-white pl-3.5 pr-10 text-base text-kavo-ink transition-colors focus:border-kavo-blue-ink focus:outline-none focus:ring-4 focus:ring-kavo-blue/15',
            error ? 'border-kavo-coral-ink' : 'border-kavo-border hover:border-slate-300',
          )}
          {...rest}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-kavo-gray"
        />
      </div>
      {error && (
        <p
          id={`${selectId}-error`}
          className="mt-1.5 flex items-start gap-1.5 text-sm text-kavo-coral-ink"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
