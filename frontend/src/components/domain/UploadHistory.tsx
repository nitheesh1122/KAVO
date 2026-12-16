import type { UploadBatchView } from '@kavo/shared';
import {
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  FileText,
  Loader2,
  type LucideIcon,
  MessageCircleQuestion,
} from 'lucide-react';

import { useUploadHistory } from '../../features/uploads/api';
import { formatDate } from '../../lib/format';
import { Alert } from '../ui/Alert';
import { Badge, type BadgeTone } from '../ui/Badge';
import { Button } from '../ui/Button';
import { EmptyState } from '../ui/EmptyState';
import { Skeleton } from '../ui/Skeleton';

const STATUS: Record<
  UploadBatchView['status'],
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  queued: { label: 'Waiting', tone: 'info', icon: Loader2 },
  processing: { label: 'Importing', tone: 'info', icon: Loader2 },
  needs_confirmation: { label: 'Needs your input', tone: 'warning', icon: MessageCircleQuestion },
  done: { label: 'Imported', tone: 'success', icon: CheckCircle2 },
  failed: { label: 'Failed', tone: 'danger', icon: CircleAlert },
};

function summary(batch: UploadBatchView): string {
  const { imported, duplicates, failed } = batch.counts;
  if (batch.status !== 'done') return `${(batch.fileSize / 1024).toFixed(0)} KB`;
  const parts = [`${imported} added`];
  if (duplicates > 0) parts.push(`${duplicates} skipped`);
  if (failed > 0) parts.push(`${failed} unreadable`);
  return parts.join(' · ');
}

/** §8.2 history below the upload area; one list layout for phones and desktop. */
export function UploadHistory({
  activeId,
  onOpen,
}: {
  activeId: string | null;
  onOpen: (id: string) => void;
}) {
  const history = useUploadHistory();

  if (history.isPending) {
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading upload history</span>
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (history.isError) {
    return (
      <Alert tone="error" title="We couldn’t load your uploads">
        {history.error.message}
      </Alert>
    );
  }

  const batches = history.data.pages.flatMap((page) => page.data);
  if (batches.length === 0) {
    return (
      <EmptyState icon={FileText} tone="blue" title="No uploads yet">
        Statements you upload will be listed here.
      </EmptyState>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-kavo-border overflow-hidden rounded-card border border-kavo-border bg-white">
        {batches.map((batch) => {
          const { label, tone, icon: Icon } = STATUS[batch.status];
          return (
            <li key={batch.id}>
              <button
                type="button"
                onClick={() => onOpen(batch.id)}
                aria-current={batch.id === activeId ? 'true' : undefined}
                className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-kavo-bg focus-visible:bg-kavo-bg aria-[current=true]:border-l-4 aria-[current=true]:border-kavo-blue-ink aria-[current=true]:bg-kavo-bg"
              >
                <FileText aria-hidden="true" className="h-5 w-5 shrink-0 text-kavo-gray" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-kavo-ink">
                    {batch.filename}
                  </span>
                  <span className="block text-sm text-kavo-gray">
                    {formatDate(batch.createdAt)} · {summary(batch)}
                  </span>
                </span>
                <Badge tone={tone} icon={<Icon aria-hidden="true" className="h-3.5 w-3.5" />}>
                  {label}
                </Badge>
                <ChevronRight
                  aria-hidden="true"
                  className="hidden h-4 w-4 text-kavo-gray sm:block"
                />
              </button>
            </li>
          );
        })}
      </ul>
      {history.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            loading={history.isFetchingNextPage}
            onClick={() => void history.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      )}
    </div>
  );
}
