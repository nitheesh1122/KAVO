import { PauseCircle, Sparkles, X } from 'lucide-react';
import { useState } from 'react';

import { useJevStatus } from '../../features/health/api';

const DISMISS_KEY = 'kavo.jevBanner.dismissed';

function dismissed(): string | null {
  try {
    return sessionStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

/**
 * §10.4 "UI banner": automatic sorting is paused (breaker open) or not switched
 * on yet. Nothing is guessed meanwhile — new rows wait in review. Dismissible
 * for the browser session per state.
 */
export function JevStatusBanner() {
  const status = useJevStatus();
  const [hidden, setHidden] = useState(dismissed());
  const state = status.data?.jevBreaker;
  if (!state || state === 'closed' || hidden === state) return null;

  const paused = state === 'open';
  const Icon = paused ? PauseCircle : Sparkles;
  return (
    <div
      role="status"
      className={
        paused
          ? 'mb-6 flex items-start gap-3 rounded-card bg-kavo-amber-tint px-4 py-3 text-sm text-kavo-amber-ink'
          : 'mb-6 flex items-start gap-3 rounded-card bg-kavo-blue-tint px-4 py-3 text-sm text-kavo-blue-ink'
      }
    >
      <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <p className="flex-1">
        <span className="font-semibold">
          {paused ? 'Automatic sorting is paused.' : 'Automatic sorting isn’t switched on yet.'}
        </span>{' '}
        {paused
          ? 'New transactions wait in Needs review and are sorted once it resumes. Nothing is lost.'
          : 'New transactions are filed under Other for you to review; totals and charts still work.'}
      </p>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          try {
            sessionStorage.setItem(DISMISS_KEY, state);
          } catch {
            // The banner simply stays hidden for this page view.
          }
          setHidden(state);
        }}
        className="-m-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-white/60"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
