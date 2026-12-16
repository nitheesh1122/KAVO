import { cn } from '../../lib/cn';

/** Loading placeholder; decorative, so hidden from assistive tech (pair it with a status label). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('block animate-pulse rounded-input bg-slate-200/80', className)}
    />
  );
}
