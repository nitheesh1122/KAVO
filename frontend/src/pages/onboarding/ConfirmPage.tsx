import type { BatchRowView } from '@kavo/shared';
import { CircleHelp, Sparkles, UserRound } from 'lucide-react';
import { Navigate, useSearchParams } from 'react-router';

import { CategorySelect } from '../../components/domain/CategorySelect';
import { OnboardingLayout } from '../../components/domain/OnboardingLayout';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { CurrencyText } from '../../components/ui/CurrencyText';
import { Skeleton } from '../../components/ui/Skeleton';
import { useCompleteOnboarding } from '../../features/account/api';
import { useSession } from '../../features/auth/sessionContext';
import { useUpdateTransaction } from '../../features/transactions/api';
import { useBatch, useBatchRows } from '../../features/uploads/api';
import { formatDate } from '../../lib/format';

const ROWS_SHOWN = 8;

/** Who set the category, in words and an icon (never colour alone). */
function SourceNote({ row }: { row: BatchRowView }) {
  if (row.categorySource === 'user') {
    return (
      <span className="inline-flex items-center gap-1">
        <UserRound aria-hidden="true" className="h-3.5 w-3.5" />
        Set by you
      </span>
    );
  }
  if (row.categorySource === 'jev' && row.categoryConfidence !== null) {
    return (
      <span className="inline-flex items-center gap-1">
        <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
        Sorted by Kavo · {Math.round(row.categoryConfidence * 100)}% sure
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <CircleHelp aria-hidden="true" className="h-3.5 w-3.5" />
      Not sorted yet
    </span>
  );
}

/** Inline fix (§8.2 "each fixable inline"): the user's choice wins permanently. */
function RowCategory({ row }: { row: BatchRowView }) {
  const update = useUpdateTransaction();
  return (
    <span className="inline-flex flex-col gap-1">
      <CategorySelect
        label={`Category for ${row.description}`}
        value={row.category}
        disabled={update.isPending}
        onChange={(category) => update.mutate({ id: row.id, body: { category } })}
      />
      {update.isError && (
        <span role="alert" className="font-semibold text-kavo-coral-ink">
          {update.error.message}
        </span>
      )}
    </span>
  );
}

/**
 * Onboarding step 3 (§8.2 "Here's what we found"): the imported rows Kavo is
 * least sure about come first. Fixing them inline arrives with the
 * transactions API in Phase C (DECISIONS.md A17).
 */
export function OnboardingConfirmPage() {
  const [params] = useSearchParams();
  const batchId = params.get('batch');
  const { me } = useSession();
  const batch = useBatch(batchId);
  const rows = useBatchRows(batch.data?.status === 'done' ? batchId : null, ROWS_SHOWN);
  const complete = useCompleteOnboarding();

  if (!batchId) return <Navigate to="/onboarding/upload" replace />;
  if (batch.data && batch.data.status !== 'done') {
    return <Navigate to={`/onboarding/upload?batch=${encodeURIComponent(batchId)}`} replace />;
  }

  // Completing refreshes the profile; the onboarding guard then moves on to the dashboard.
  const finish = () => complete.mutate();

  const loading = batch.isPending || rows.isPending;
  const loadError = batch.error ?? rows.error;

  return (
    <OnboardingLayout step={2}>
      <h1 className="text-xl font-extrabold text-kavo-navy">Here’s what we found</h1>
      {batch.data && (
        <p className="mt-1 text-sm text-kavo-gray">
          {batch.data.counts.imported} transactions from {batch.data.filename}. The ones we’re least
          sure about are at the top.
        </p>
      )}

      <div className="mt-6">
        {loadError ? (
          <div className="space-y-3">
            <Alert tone="error" title="We couldn’t load your transactions">
              {loadError.message}
            </Alert>
            <Button
              variant="secondary"
              onClick={() => {
                void batch.refetch();
                void rows.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : loading || !rows.data ? (
          <div role="status" className="space-y-3">
            <span className="sr-only">Loading your transactions</span>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : rows.data.length === 0 ? (
          <Alert tone="info" title="No new transactions in this file">
            Everything in it had already been imported.
          </Alert>
        ) : (
          <ul
            aria-label="Imported transactions"
            className="divide-y divide-kavo-border rounded-card border border-kavo-border"
          >
            {rows.data.map((row) => (
              <li key={row.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-semibold text-kavo-ink">
                    {row.description}
                  </p>
                  <p className="mt-0.5 text-sm text-kavo-gray">{formatDate(row.date)}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-kavo-gray">
                    <RowCategory row={row} />
                    {row.reviewStatus === 'pending' && <Badge tone="warning">Needs review</Badge>}
                    <SourceNote row={row} />
                  </div>
                </div>
                <CurrencyText
                  amountMinor={row.amountMinor}
                  hidden={me?.prefs.hideAmounts ?? false}
                  className="shrink-0 text-sm"
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6">
        <Alert tone="info">
          Change any category that looks wrong — you can do the same later from Transactions. Rows
          marked “Needs review” stay flagged until you check them.
        </Alert>
      </div>

      {complete.isError && (
        <div className="mt-4">
          <Alert tone="error" title="We couldn’t finish setup">
            {complete.error.message} Please try again.
          </Alert>
        </div>
      )}

      <Button
        size="lg"
        className="mt-6 w-full sm:w-auto"
        loading={complete.isPending}
        disabled={loading || Boolean(loadError) || complete.isPending}
        onClick={finish}
      >
        {complete.isError ? 'Try again' : 'Looks good — go to my dashboard'}
      </Button>
    </OnboardingLayout>
  );
}
