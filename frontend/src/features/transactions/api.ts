import type {
  ApplySimilarResult,
  TransactionListMeta,
  TransactionView,
  UpdateTransactionRequest,
} from '@kavo/shared';
import {
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';

import { apiEnvelope, apiRequest } from '../../lib/api';
import type { TransactionFilters } from './filters';

const enc = encodeURIComponent;

export const transactionsApi = {
  list: (filters: TransactionFilters, cursor?: string) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    if (cursor) params.set('cursor', cursor);
    const query = params.toString();
    return apiEnvelope<TransactionView[], TransactionListMeta>(
      `/transactions${query ? `?${query}` : ''}`,
    );
  },
  update: (id: string, body: UpdateTransactionRequest) =>
    apiRequest<TransactionView>(`/transactions/${enc(id)}`, { method: 'PATCH', body }),
  remove: (id: string) => apiRequest<undefined>(`/transactions/${enc(id)}`, { method: 'DELETE' }),
  applySimilar: (id: string) =>
    apiRequest<ApplySimilarResult>(`/transactions/${enc(id)}/apply-similar`, { method: 'POST' }),
  resolveReview: (id: string, value: string) =>
    apiRequest<undefined>(`/review/${enc(id)}/resolve`, { method: 'POST', body: { value } }),
  dismissReview: (id: string) =>
    apiRequest<undefined>(`/review/${enc(id)}/dismiss`, { method: 'POST' }),
};

export const transactionKeys = {
  all: ['transactions'] as const,
  list: (filters: TransactionFilters) => [...transactionKeys.all, 'list', filters] as const,
};

export function useTransactions(filters: TransactionFilters) {
  return useInfiniteQuery({
    queryKey: transactionKeys.list(filters),
    queryFn: ({ pageParam }) => transactionsApi.list(filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.meta?.nextCursor ?? undefined,
  });
}

/**
 * Any change to a transaction can move totals, review counts, budget ratings,
 * bill matches and batch rows, so every query derived from transactions is
 * refreshed. Only queries on screen refetch; the rest are just marked stale.
 */
export function invalidateMoneyQueries(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: transactionKeys.all }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['uploads'] }),
    queryClient.invalidateQueries({ queryKey: ['budgets'] }),
    queryClient.invalidateQueries({ queryKey: ['reminders'] }),
  ]);
}

function useInvalidateMoney() {
  const queryClient = useQueryClient();
  return () => invalidateMoneyQueries(queryClient);
}

export function useUpdateTransaction() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateTransactionRequest }) =>
      transactionsApi.update(id, body),
    onSuccess: invalidate,
  });
}

export function useDeleteTransaction() {
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: transactionsApi.remove, onSuccess: invalidate });
}

export function useApplySimilar() {
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: transactionsApi.applySimilar, onSuccess: invalidate });
}

export function useResolveReview() {
  const invalidate = useInvalidateMoney();
  return useMutation({
    mutationFn: ({ id, value }: { id: string; value: string }) =>
      transactionsApi.resolveReview(id, value),
    onSuccess: invalidate,
  });
}

export function useDismissReview() {
  const invalidate = useInvalidateMoney();
  return useMutation({ mutationFn: transactionsApi.dismissReview, onSuccess: invalidate });
}
