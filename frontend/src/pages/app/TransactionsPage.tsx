import { FileUp, SearchX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { ApplySimilarBanner } from '../../components/domain/ApplySimilarBanner';
import { TransactionFilters } from '../../components/domain/TransactionFilters';
import { TransactionRow } from '../../components/domain/TransactionRow';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { EmptyState } from '../../components/ui/EmptyState';
import { Skeleton } from '../../components/ui/Skeleton';
import { useSession } from '../../features/auth/sessionContext';
import { useTransactions } from '../../features/transactions/api';
import { useTransactionFilters } from '../../features/transactions/filters';

interface Corrected {
  id: string;
  description: string;
  category: string;
}

/** §8.2 Transactions: filter bar, rows with inline edits, cursor "Load more". */
export function TransactionsPage() {
  const { me } = useSession();
  const { filters, setFilter, reset, active } = useTransactionFilters();
  const transactions = useTransactions(filters);
  const [corrected, setCorrected] = useState<Corrected | null>(null);

  const pages = transactions.data?.pages ?? [];
  const rows = pages.flatMap((p) => p.data);
  const pendingReview = pages[0]?.meta?.pendingReview;

  let body;
  if (transactions.isPending) {
    body = (
      <div role="status" className="space-y-3 p-5">
        <span className="sr-only">Loading transactions</span>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
    );
  } else if (transactions.isError) {
    body = (
      <div className="space-y-3 p-5">
        <Alert tone="error" title="We couldn’t load your transactions">
          {transactions.error.message}
        </Alert>
        <Button variant="secondary" onClick={() => void transactions.refetch()}>
          Try again
        </Button>
      </div>
    );
  } else if (rows.length === 0 && active) {
    body = (
      <EmptyState
        icon={SearchX}
        tone="amber"
        title="Nothing matches these filters"
        action={
          <Button variant="secondary" onClick={reset}>
            Clear filters
          </Button>
        }
      >
        Try a wider date range or a different category.
      </EmptyState>
    );
  } else if (rows.length === 0) {
    body = (
      <EmptyState
        icon={FileUp}
        tone="blue"
        title="No transactions yet"
        action={
          <Link to="/app/uploads" className={buttonClasses('primary')}>
            Upload a statement
          </Link>
        }
      >
        Upload a CSV bank statement and your transactions will appear here.
      </EmptyState>
    );
  } else {
    body = (
      <ul aria-label="Transactions" className="divide-y divide-kavo-border">
        {rows.map((txn) => (
          <TransactionRow
            key={txn.id}
            txn={txn}
            hideAmounts={me?.prefs.hideAmounts ?? false}
            onCategoryChosen={(t, category) =>
              setCorrected({ id: t.id, description: t.description, category })
            }
          />
        ))}
      </ul>
    );
  }

  return (
    <section>
      <h1 className="text-xl font-extrabold text-kavo-navy">Transactions</h1>
      <p className="mt-1 text-sm text-kavo-gray">
        Check how each transaction was sorted and fix anything that looks wrong.
      </p>

      <div className="mt-6">
        <TransactionFilters
          key={filters.q ?? ''}
          filters={filters}
          pendingReview={pendingReview}
          onChange={setFilter}
          onReset={reset}
          active={active}
        />
      </div>

      {corrected && (
        <div className="mt-4">
          <ApplySimilarBanner
            key={corrected.id + corrected.category}
            txnId={corrected.id}
            description={corrected.description}
            category={corrected.category}
            onClose={() => setCorrected(null)}
          />
        </div>
      )}

      <div className="mt-4 overflow-hidden rounded-card border border-kavo-border bg-white shadow-sm">
        {body}
      </div>

      {transactions.hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button
            variant="secondary"
            loading={transactions.isFetchingNextPage}
            onClick={() => void transactions.fetchNextPage()}
          >
            Load more
          </Button>
        </div>
      )}
    </section>
  );
}
