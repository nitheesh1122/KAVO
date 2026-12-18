import { useSearchParams } from 'react-router';

/** Filters live in the URL (§4), so a reload or a shared link keeps them. */
export const FILTER_KEYS = ['from', 'to', 'category', 'kind', 'review', 'q'] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export type TransactionFilters = Partial<Record<FilterKey, string>>;

export function useTransactionFilters() {
  const [params, setParams] = useSearchParams();
  const filters: TransactionFilters = {};
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }

  const setFilter = (key: FilterKey, value: string | undefined) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const reset = () => setParams({}, { replace: true });
  const active = Object.keys(filters).length > 0;
  return { filters, setFilter, reset, active };
}
