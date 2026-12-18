import { type Category, CATEGORIES } from '@kavo/shared';
import { ChevronDown } from 'lucide-react';

import { cn } from '../../lib/cn';

/** Compact category picker for a row; its label names the row for screen readers. */
export function CategorySelect({
  value,
  label,
  onChange,
  disabled = false,
  className,
}: {
  value: string;
  label: string;
  onChange: (category: Category) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <span className={cn('relative inline-block', className)}>
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as Category)}
        className="h-9 w-full appearance-none rounded-full border border-kavo-border bg-white pl-3 pr-8 text-sm font-semibold text-kavo-ink hover:border-slate-300 focus:border-kavo-blue-ink focus:outline-none focus:ring-4 focus:ring-kavo-blue/15 disabled:opacity-60"
      >
        {CATEGORIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-kavo-gray"
      />
    </span>
  );
}
