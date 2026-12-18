import type { UploadBatchView } from '@kavo/shared';
import { CheckCircle2, CircleAlert, Copy, FileWarning, Loader2, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';

import { describeFailure, ROW_ERROR_COPY } from '../../features/uploads/copy';
import { Alert } from '../ui/Alert';

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: number }) {
  return (
    <div className="flex items-center gap-3 rounded-input bg-kavo-bg px-4 py-3">
      {icon}
      <div>
        <p className="num text-lg font-extrabold text-kavo-navy">{value}</p>
        <p className="text-sm text-kavo-gray">{label}</p>
      </div>
    </div>
  );
}

/**
 * The state of one upload (§8.2): processing, done with counts, or failed with
 * a reason. Unreadable rows are listed with their line numbers, never hidden.
 */
export function BatchStatus({ batch, actions }: { batch: UploadBatchView; actions?: ReactNode }) {
  if (batch.status === 'queued' || batch.status === 'processing') {
    return (
      <div role="status" className="flex items-center gap-3 py-2">
        <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin text-kavo-blue-ink" />
        <div>
          <p className="font-bold text-kavo-navy">
            {batch.status === 'queued' ? 'Waiting to start…' : 'Reading your transactions…'}
          </p>
          <p className="text-sm text-kavo-gray">
            {batch.filename} · this usually takes a few seconds
          </p>
        </div>
      </div>
    );
  }

  if (batch.status === 'failed') {
    return (
      <div className="space-y-4">
        <Alert tone="error" title={`We couldn’t import ${batch.filename}`}>
          {describeFailure(batch.failureCode)}
        </Alert>
        {actions}
      </div>
    );
  }

  if (batch.status !== 'done') return null;
  const { counts, decisionStats } = batch;

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3" role="status">
        <CheckCircle2
          aria-hidden="true"
          className="mt-0.5 h-6 w-6 shrink-0 text-kavo-emerald-ink"
        />
        <div>
          <p className="font-bold text-kavo-navy">Import finished</p>
          <p className="text-sm text-kavo-gray">
            {batch.filename}
            {batch.layout ? ` · read using the ${batch.layout}` : ''}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat
          icon={<CheckCircle2 aria-hidden="true" className="h-5 w-5 text-kavo-emerald-ink" />}
          label="transactions added"
          value={counts.imported}
        />
        <Stat
          icon={<Copy aria-hidden="true" className="h-5 w-5 text-kavo-blue-ink" />}
          label="already imported, skipped"
          value={counts.duplicates}
        />
        <Stat
          icon={<FileWarning aria-hidden="true" className="h-5 w-5 text-kavo-amber-ink" />}
          label="rows we couldn’t read"
          value={counts.failed}
        />
      </div>

      {decisionStats.degraded ? (
        <Alert tone="warning" title="Sorting is paused for now">
          Automatic categorisation wasn’t available, so new transactions are filed under Other and
          marked for review. Nothing was lost — Kavo tries again automatically every 15 minutes.
        </Alert>
      ) : (
        decisionStats.reviewCount > 0 && (
          <Alert tone="info" title={`${decisionStats.reviewCount} to double-check`}>
            <span className="inline-flex items-center gap-1">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              We sorted the rest; a few we weren’t sure about are marked for your review.
            </span>
          </Alert>
        )
      )}

      {batch.rowErrors.length > 0 && (
        <details className="rounded-input border border-kavo-border px-4 py-3">
          <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-kavo-ink">
            <CircleAlert aria-hidden="true" className="h-4 w-4 text-kavo-amber-ink" />
            See the {batch.rowErrors.length} row{batch.rowErrors.length === 1 ? '' : 's'} we
            couldn’t read
          </summary>
          <ul className="mt-3 space-y-1 text-sm text-kavo-gray">
            {batch.rowErrors.map((e) => (
              <li key={`${e.line}-${e.code}`}>
                Line {e.line}: {ROW_ERROR_COPY[e.code as keyof typeof ROW_ERROR_COPY] ?? e.code}
                {e.column ? ` (${e.column})` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}

      {actions}
    </div>
  );
}
