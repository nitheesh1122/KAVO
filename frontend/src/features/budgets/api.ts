import type {
  BudgetStatusResponse,
  BudgetView,
  CreateBudgetRequest,
  UpdateBudgetRequest,
} from '@kavo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiRequest } from '../../lib/api';

const enc = encodeURIComponent;

export const budgetKeys = {
  all: ['budgets'] as const,
  list: () => [...budgetKeys.all, 'list'] as const,
  status: () => [...budgetKeys.all, 'status'] as const,
};

export function useBudgets() {
  return useQuery({
    queryKey: budgetKeys.list(),
    queryFn: () => apiRequest<BudgetView[]>('/budgets'),
  });
}

/** The latest month with data (server default); Jev rates every active budget in one call. */
export function useBudgetStatus() {
  return useQuery({
    queryKey: budgetKeys.status(),
    queryFn: () => apiRequest<BudgetStatusResponse>('/budgets/status'),
  });
}

function useInvalidateBudgets() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: budgetKeys.all });
}

export function useCreateBudget() {
  const invalidate = useInvalidateBudgets();
  return useMutation({
    mutationFn: (body: CreateBudgetRequest) =>
      apiRequest<BudgetView>('/budgets', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useUpdateBudget() {
  const invalidate = useInvalidateBudgets();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateBudgetRequest }) =>
      apiRequest<BudgetView>(`/budgets/${enc(id)}`, { method: 'PATCH', body }),
    onSuccess: invalidate,
  });
}

export function useDeleteBudget() {
  const invalidate = useInvalidateBudgets();
  return useMutation({
    mutationFn: (id: string) => apiRequest<undefined>(`/budgets/${enc(id)}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}
