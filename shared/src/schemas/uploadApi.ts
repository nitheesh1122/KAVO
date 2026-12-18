import { z } from 'zod';

import { columnMappingSchema, dateOrderSchema } from './upload.js';

/** `POST /uploads/:id/mapping` — the user's confirmed mapping (and date order when asked). */
export const confirmMappingRequestSchema = z.object({
  mapping: columnMappingSchema,
  dateFormat: dateOrderSchema.optional(),
});
export type ConfirmMappingRequest = z.infer<typeof confirmMappingRequestSchema>;

export const UPLOAD_STATUSES = [
  'queued',
  'processing',
  'needs_confirmation',
  'done',
  'failed',
] as const;
export type UploadStatus = (typeof UPLOAD_STATUSES)[number];

/** `GET /uploads/:id` and history rows. Never contains file content except `preview`. */
export interface UploadBatchView {
  id: string;
  filename: string;
  fileSize: number;
  status: UploadStatus;
  failureCode: string | null;
  confirmationReasons: string[];
  headers: string[];
  columnMapping: Record<string, string>;
  mappingConfidence: Record<string, number>;
  dateFormat: 'DD/MM/YYYY' | 'MM/DD/YYYY' | null;
  /** Name of the preset layout the file matched (A21), e.g. "Kavo template". */
  layout: string | null;
  counts: { total: number; imported: number; duplicates: number; failed: number };
  rowErrors: { line: number; code: string; column: string | null }[];
  decisionStats: {
    calls: number;
    cacheHits: number;
    costUsd: number;
    reviewCount: number;
    degraded: boolean;
  };
  createdAt: string;
  finishedAt: string | null;
  /** First rows of the user's own file, only while the batch waits for confirmation. */
  preview?: string[][];
}

/** `GET /uploads/:id/rows` limit (DECISIONS.md A17). */
export const batchRowsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

/** One imported row of a batch, as the onboarding confirm screen shows it (A17). */
export interface BatchRowView {
  id: string;
  date: string;
  description: string;
  amountMinor: number;
  kind: 'income' | 'expense' | 'transfer';
  category: string;
  categorySource: 'jev' | 'user' | 'import';
  categoryConfidence: number | null;
  reviewStatus: 'none' | 'pending' | 'resolved';
}
