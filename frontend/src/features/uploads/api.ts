import type { BatchRowView, ConfirmMappingRequest, UploadBatchView } from '@kavo/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiEnvelope, apiRequest } from '../../lib/api';

interface Accepted {
  batchId: string;
  status: UploadBatchView['status'];
}

export const uploadsApi = {
  create: (file: File) => {
    const body = new FormData();
    body.append('file', file, file.name);
    return apiRequest<Accepted>('/uploads', { method: 'POST', body });
  },
  list: (cursor?: string) =>
    apiEnvelope<UploadBatchView[], { nextCursor: string | null }>(
      `/uploads${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    ),
  get: (id: string) => apiRequest<UploadBatchView>(`/uploads/${encodeURIComponent(id)}`),
  rows: (id: string, limit: number) =>
    apiRequest<BatchRowView[]>(`/uploads/${encodeURIComponent(id)}/rows?limit=${limit}`),
  confirmMapping: (id: string, body: ConfirmMappingRequest) =>
    apiRequest<Accepted>(`/uploads/${encodeURIComponent(id)}/mapping`, { method: 'POST', body }),
};

export const uploadKeys = {
  all: ['uploads'] as const,
  list: () => [...uploadKeys.all, 'list'] as const,
  batch: (id: string) => [...uploadKeys.all, 'batch', id] as const,
  rows: (id: string, limit: number) => [...uploadKeys.all, 'rows', id, limit] as const,
};

/** Statuses the server is still working through; the batch is polled meanwhile. */
export const isInProgress = (status: UploadBatchView['status']) =>
  status === 'queued' || status === 'processing';

export const POLL_MS = 1000;

/** One batch, polled while it is queued or processing (§8.2). */
export function useBatch(id: string | null) {
  return useQuery({
    queryKey: uploadKeys.batch(id ?? ''),
    queryFn: () => uploadsApi.get(id ?? ''),
    enabled: id !== null,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status && isInProgress(status) ? POLL_MS : false;
    },
  });
}

export function useUploadHistory() {
  return useInfiniteQuery({
    queryKey: uploadKeys.list(),
    queryFn: ({ pageParam }) => uploadsApi.list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.meta?.nextCursor ?? undefined,
  });
}

export function useBatchRows(id: string | null, limit = 10) {
  return useQuery({
    queryKey: uploadKeys.rows(id ?? '', limit),
    queryFn: () => uploadsApi.rows(id ?? '', limit),
    enabled: id !== null,
  });
}

export function useCreateUpload() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: uploadsApi.create,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: uploadKeys.list() }),
  });
}

export function useConfirmMapping(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ConfirmMappingRequest) => uploadsApi.confirmMapping(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: uploadKeys.all }),
  });
}
