import { cn } from '../../lib/cn';

/**
 * Placeholder wordmark until the real logo arrives — swap this one component.
 * `tone="light"` is for the navy sidebar.
 */
export function Logo({
  tone = 'dark',
  className,
}: {
  tone?: 'dark' | 'light';
  className?: string;
}) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <span
        aria-hidden="true"
        className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-kavo-emerald-ink text-base font-extrabold text-white"
      >
        K
      </span>
      <span
        className={cn(
          'text-lg font-extrabold tracking-tight',
          tone === 'light' ? 'text-white' : 'text-kavo-navy',
        )}
      >
        Kavo
      </span>
    </span>
  );
}
