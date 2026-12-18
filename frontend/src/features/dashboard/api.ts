import type {
  CategoryTotal,
  DashboardBounds,
  DashboardSummary,
  Insight,
  TrendPoint,
} from '@kavo/shared';
import { useQuery } from '@tanstack/react-query';

import { apiRequest } from '../../lib/api';
import type { ResolvedRange } from './range';

function query(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined) search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : '';
}

export const dashboardKeys = {
  all: ['dashboard'] as const,
  bounds: () => [...dashboardKeys.all, 'bounds'] as const,
  summary: (r: ResolvedRange) => [...dashboardKeys.all, 'summary', r.from, r.to] as const,
  byCategory: (r: ResolvedRange) => [...dashboardKeys.all, 'by-category', r.from, r.to] as const,
  trend: (to: string | undefined) => [...dashboardKeys.all, 'trend', to] as const,
  insights: (month: string | undefined) => [...dashboardKeys.all, 'insights', month] as const,
};

export function useDashboardBounds() {
  return useQuery({
    queryKey: dashboardKeys.bounds(),
    queryFn: () => apiRequest<DashboardBounds>('/dashboard/bounds'),
  });
}

export function useSummary(range: ResolvedRange | null) {
  return useQuery({
    queryKey: dashboardKeys.summary(range ?? {}),
    queryFn: () =>
      apiRequest<DashboardSummary>(
        `/dashboard/summary${query({ from: range?.from, to: range?.to })}`,
      ),
    enabled: range !== null,
  });
}

export function useByCategory(range: ResolvedRange | null) {
  return useQuery({
    queryKey: dashboardKeys.byCategory(range ?? {}),
    queryFn: () =>
      apiRequest<CategoryTotal[]>(
        `/dashboard/by-category${query({ from: range?.from, to: range?.to })}`,
      ),
    enabled: range !== null,
  });
}

/** Six months ending with the range's last month (or the latest data). */
export function useTrend(range: ResolvedRange | null) {
  return useQuery({
    queryKey: dashboardKeys.trend(range?.to),
    queryFn: () =>
      apiRequest<TrendPoint[]>(`/dashboard/trend${query({ months: 6, to: range?.to })}`),
    enabled: range !== null,
  });
}

export function useInsights(range: ResolvedRange | null) {
  const month = range?.to?.slice(0, 7);
  return useQuery({
    queryKey: dashboardKeys.insights(month),
    queryFn: () => apiRequest<Insight[]>(`/dashboard/insights${query({ month })}`),
    enabled: range !== null,
  });
}
