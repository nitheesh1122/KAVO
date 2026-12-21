import { useQuery } from '@tanstack/react-query';

import { apiRequest } from '../../lib/api';

export interface Health {
  ok: boolean;
  db: string;
  jevBreaker: 'closed' | 'open' | 'unconfigured';
}

/** Polls `/healthz` so the app can say when automatic sorting is paused (§10.4). */
export function useJevStatus() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<Health>('/healthz'),
    refetchInterval: 5 * 60_000,
    retry: false,
  });
}
