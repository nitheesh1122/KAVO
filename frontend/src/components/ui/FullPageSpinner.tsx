import { Loader2 } from 'lucide-react';

export function FullPageSpinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-kavo-bg" role="status">
      <Loader2 aria-hidden="true" className="h-8 w-8 animate-spin text-kavo-emerald-ink" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
