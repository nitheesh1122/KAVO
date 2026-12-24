import type { UploadBatchView } from '@kavo/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { BatchStatus } from '../../components/domain/BatchStatus';
import { MappingForm } from '../../components/domain/MappingForm';
import { PrivacyNoticeModal } from '../../components/domain/PrivacyNoticeModal';
import { TemplateHelp } from '../../components/domain/TemplateHelp';
import { UploadDropzone } from '../../components/domain/UploadDropzone';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Skeleton } from '../../components/ui/Skeleton';
import { ApiError } from '../../lib/api';
import { usePrivacyAccepted } from '../account/api';
import { invalidateMoneyQueries } from '../transactions/api';
import { isInProgress, uploadKeys, useBatch, useCreateUpload } from './api';
import { describeFailure } from './copy';

function uploadErrorText(error: Error): string {
  if (error instanceof ApiError && error.code === 'UPLOAD_PARSE_FAILED') {
    const reason = (error.details as { reason?: string } | undefined)?.reason ?? null;
    return describeFailure(reason);
  }
  return error.message;
}

/**
 * The upload journey of §8.2 — privacy notice (first time only) → dropzone →
 * uploading → processing (polled) → column confirmation when asked → done or
 * failed. The active batch id is owned by the page (kept in the URL), so a
 * reload resumes where the user was.
 */
export function UploadFlow({
  batchId,
  onBatchChange,
  doneActions,
}: {
  batchId: string | null;
  onBatchChange: (id: string | null) => void;
  /** Extra actions once a batch has finished importing. */
  doneActions?: (batch: UploadBatchView) => ReactNode;
}) {
  const queryClient = useQueryClient();
  const privacyAccepted = usePrivacyAccepted();
  const create = useCreateUpload();
  const batch = useBatch(batchId);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [showNotice, setShowNotice] = useState(false);

  const status = batch.data?.status;
  useEffect(() => {
    // A batch leaving the queue changes the history list — and, once rows are
    // imported, every money view (queries are cached for a while, PERF-3).
    if (status && !isInProgress(status)) {
      void queryClient.invalidateQueries({ queryKey: uploadKeys.list() });
      if (status === 'done') void invalidateMoneyQueries(queryClient);
    }
  }, [status, queryClient]);

  const send = (file: File) => {
    create.mutate(file, {
      onSuccess: (accepted) => {
        setPendingFile(null);
        onBatchChange(accepted.batchId);
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'PRIVACY_NOTICE_REQUIRED') {
          setShowNotice(true);
        }
      },
    });
  };

  const onFile = (file: File) => {
    setPendingFile(file);
    if (privacyAccepted) send(file);
    else setShowNotice(true);
  };

  const startOver = (
    <Button variant="secondary" onClick={() => onBatchChange(null)}>
      Upload another file
    </Button>
  );

  let body: ReactNode;
  if (batchId === null) {
    body = create.isPending ? (
      <div role="status" className="flex items-center gap-3 py-6">
        <Loader2 aria-hidden="true" className="h-6 w-6 animate-spin text-kavo-blue-ink" />
        <p className="font-bold text-kavo-navy">Uploading {pendingFile?.name}…</p>
      </div>
    ) : (
      <div className="space-y-4">
        <UploadDropzone onFile={onFile} />
        <TemplateHelp />
        {create.isError &&
          !(
            create.error instanceof ApiError && create.error.code === 'PRIVACY_NOTICE_REQUIRED'
          ) && (
            <Alert tone="error" title="That upload didn’t work">
              {uploadErrorText(create.error)}
            </Alert>
          )}
      </div>
    );
  } else if (batch.isPending) {
    body = (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading this upload</span>
        <Skeleton className="h-6 w-1/2" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  } else if (batch.isError) {
    body = (
      <div className="space-y-4">
        <Alert tone="error" title="We couldn’t load this upload">
          {batch.error.message}
        </Alert>
        {startOver}
      </div>
    );
  } else if (batch.data.status === 'needs_confirmation') {
    body = (
      <MappingForm
        key={`${batch.data.id}:${batch.data.confirmationReasons.join(',')}`}
        batch={batch.data}
      />
    );
  } else {
    body = (
      <BatchStatus
        batch={batch.data}
        actions={
          batch.data.status === 'done' ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              {doneActions?.(batch.data)}
              {startOver}
            </div>
          ) : batch.data.status === 'failed' ? (
            <Button onClick={() => onBatchChange(null)}>Try another file</Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <>
      {body}
      {showNotice && (
        <PrivacyNoticeModal
          onCancel={() => {
            setShowNotice(false);
            setPendingFile(null);
          }}
          onAccepted={() => {
            setShowNotice(false);
            if (pendingFile) send(pendingFile);
          }}
        />
      )}
    </>
  );
}
