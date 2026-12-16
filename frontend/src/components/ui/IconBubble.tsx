import type { LucideIcon } from 'lucide-react';

import { cn } from '../../lib/cn';

export type BubbleTone = 'emerald' | 'blue' | 'amber' | 'coral' | 'navy';

const TONES: Record<BubbleTone, string> = {
  emerald: 'bg-kavo-emerald-tint text-kavo-emerald-ink',
  blue: 'bg-kavo-blue-tint text-kavo-blue-ink',
  amber: 'bg-kavo-amber-tint text-kavo-amber-ink',
  coral: 'bg-kavo-coral-tint text-kavo-coral-ink',
  navy: 'bg-kavo-navy text-white',
};

/** A decorative icon in a soft tinted circle — the friendly visual motif. */
export function IconBubble({
  icon: Icon,
  tone = 'emerald',
  size = 'md',
  className,
}: {
  icon: LucideIcon;
  tone?: BubbleTone;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const box = { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-16 w-16' }[size];
  const glyph = { sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-7 w-7' }[size];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full',
        box,
        TONES[tone],
        className,
      )}
    >
      <Icon className={glyph} />
    </span>
  );
}
