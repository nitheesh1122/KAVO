import { Wand2, X } from 'lucide-react';

import { useApplySimilar } from '../../features/transactions/api';
import { Button } from '../ui/Button';

/**
 * §3 flow C, offered after a correction: re-sort the same merchant's other
 * transactions using this one as the example. Jev decides; the result is
 * reported in words.
 */
export function ApplySimilarBanner({
  txnId,
  description,
  category,
  onClose,
}: {
  txnId: string;
  description: string;
  category: string;
  onClose: () => void;
}) {
  const similar = useApplySimilar();
  const result = similar.data;

  return (
    <div className="flex flex-col gap-3 rounded-card border border-kavo-blue/30 bg-kavo-blue-tint px-4 py-3 text-sm text-kavo-blue-ink sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1" role="status">
        {result ? (
          <p className="font-semibold">
            {result.degraded
              ? 'Automatic sorting isn’t available right now, so nothing else was changed.'
              : result.affected === 0
                ? 'No other transactions from this merchant needed changing.'
                : `Updated ${result.affected} similar transaction${result.affected === 1 ? '' : 's'}.`}
          </p>
        ) : (
          <>
            <p className="font-semibold">Saved as {category}.</p>
            <p className="truncate">Sort other transactions like “{description}” the same way?</p>
          </>
        )}
        {similar.isError && (
          <p role="alert" className="mt-1 font-semibold text-kavo-coral-ink">
            {similar.error.message}
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        {!result && (
          <Button
            variant="secondary"
            className="h-9"
            loading={similar.isPending}
            onClick={() => similar.mutate(txnId)}
          >
            <Wand2 aria-hidden="true" className="h-4 w-4" />
            Apply to similar
          </Button>
        )}
        <Button variant="ghost" className="h-9" onClick={onClose} aria-label="Close this message">
          <X aria-hidden="true" className="h-4 w-4" />
          {result ? 'Close' : 'Not now'}
        </Button>
      </div>
    </div>
  );
}
