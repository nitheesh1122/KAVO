import type { ReactNode } from 'react';

import { cn } from '../../lib/cn';

export type BadgeTone = 'neutral' | 'success' | 'danger' | 'warning' | 'info' | 'navy';

const TONES: Record<BadgeTone, string> = {
  neutral: 'bg-slate-100 text-kavo-ink',
  success: 'bg-kavo-emerald-tint text-kavo-emerald-deep',
  danger: 'bg-kavo-coral-tint text-kavo-coral-ink',
  warning: 'bg-kavo-amber-tint text-kavo-amber-ink',
  info: 'bg-kavo-blue-tint text-kavo-blue-ink',
  navy: 'bg-kavo-navy text-white',
};

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
}: {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-sm font-semibold',
        TONES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}
