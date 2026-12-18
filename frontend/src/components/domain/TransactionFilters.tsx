import { CATEGORIES } from '@kavo/shared';
import { ClipboardCheck, Search, X } from 'lucide-react';
import { type FormEvent, useState } from 'react';

import type { FilterKey, TransactionFilters as Filters } from '../../features/transactions/filters';
import { cn } from '../../lib/cn';
import { Button } from '../ui/Button';

const KIND_OPTIONS = [
  ['', 'All kinds'],
  ['income', 'Money in'],
  ['expense', 'Money out'],
  ['transfer', 'Transfers'],
] as const;

const fieldClass =
  'h-10 w-full rounded-input border border-kavo-border bg-white px-3 text-sm text-kavo-ink hover:border-slate-300 focus:border-kavo-blue-ink focus:outline-none focus:ring-4 focus:ring-kavo-blue/15';

/**
 * §8.2 filter bar: date range, category, kind, text search and the
 * "Needs review (n)" chip. Every value is written to the URL by the page.
 */
export function TransactionFilters({
  filters,
  pendingReview,
  onChange,
  onReset,
  active,
}: {
  filters: Filters;
  pendingReview: number | undefined;
  onChange: (key: FilterKey, value: string | undefined) => void;
  onReset: () => void;
  active: boolean;
}) {
  const [query, setQuery] = useState(filters.q ?? '');
  const reviewOn = filters.review === 'pending';

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    onChange('q', query.trim() || undefined);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={reviewOn}
          onClick={() => onChange('review', reviewOn ? undefined : 'pending')}
          className={cn(
            'inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors',
            reviewOn
              ? 'border-kavo-amber-ink bg-kavo-amber-ink text-white'
              : 'border-kavo-border bg-white text-kavo-amber-ink hover:bg-kavo-amber-tint',
          )}
        >
          <ClipboardCheck aria-hidden="true" className="h-4 w-4" />
          Needs review{pendingReview === undefined ? '' : ` (${pendingReview})`}
        </button>
        {active && (
          <Button variant="ghost" onClick={onReset} className="h-9">
            <X aria-hidden="true" className="h-4 w-4" />
            Clear filters
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 items-end gap-2 lg:grid-cols-5">
        <form onSubmit={submitSearch} className="relative col-span-2 lg:col-span-1" role="search">
          <label htmlFor="txn-search" className="sr-only">
            Search descriptions
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-kavo-gray"
          />
          <input
            id="txn-search"
            type="search"
            value={query}
            placeholder="Search descriptions"
            onChange={(event) => setQuery(event.target.value)}
            onBlur={() => onChange('q', query.trim() || undefined)}
            className={cn(fieldClass, 'pl-9')}
          />
        </form>
        <div>
          <label htmlFor="txn-from" className="mb-1 block text-sm font-semibold text-kavo-ink">
            From
          </label>
          <input
            id="txn-from"
            type="date"
            value={filters.from ?? ''}
            max={filters.to}
            onChange={(event) => onChange('from', event.target.value || undefined)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="txn-to" className="mb-1 block text-sm font-semibold text-kavo-ink">
            To
          </label>
          <input
            id="txn-to"
            type="date"
            value={filters.to ?? ''}
            min={filters.from}
            onChange={(event) => onChange('to', event.target.value || undefined)}
            className={fieldClass}
          />
        </div>
        <div>
          <label htmlFor="txn-category" className="mb-1 block text-sm font-semibold text-kavo-ink">
            Category
          </label>
          <select
            id="txn-category"
            value={filters.category ?? ''}
            onChange={(event) => onChange('category', event.target.value || undefined)}
            className={fieldClass}
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="txn-kind" className="mb-1 block text-sm font-semibold text-kavo-ink">
            Kind
          </label>
          <select
            id="txn-kind"
            value={filters.kind ?? ''}
            onChange={(event) => onChange('kind', event.target.value || undefined)}
            className={fieldClass}
          >
            {KIND_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
