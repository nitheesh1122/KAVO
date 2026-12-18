import type { CategorySource } from '@kavo/shared';
import { CircleHelp, Sparkles, UserRound } from 'lucide-react';

import { cn } from '../../lib/cn';

const SOURCE = {
  jev: { label: 'Kavo', title: 'Sorted by Kavo', Icon: Sparkles, dot: 'bg-kavo-blue-ink' },
  user: { label: 'You', title: 'Set by you', Icon: UserRound, dot: 'bg-kavo-emerald-ink' },
  import: { label: 'Not sorted', title: 'Not sorted yet', Icon: CircleHelp, dot: 'bg-kavo-gray' },
} as const;

/**
 * §8.2 category badge with a source dot. Who set the category is also given as
 * an icon and words, never by the dot's colour alone.
 */
export function CategoryBadge({
  category,
  source,
  className,
}: {
  category: string;
  source: CategorySource;
  className?: string;
}) {
  const { label, title, Icon, dot } = SOURCE[source];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-slate-100 py-0.5 pl-2 pr-2.5 text-sm font-semibold text-kavo-ink',
        className,
      )}
    >
      <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', dot)} />
      {category}
      <span
        className="inline-flex items-center gap-0.5 font-medium text-kavo-navy-soft"
        title={title}
      >
        <span aria-hidden="true">·</span>
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        <span className="sr-only">{title}</span>
        <span aria-hidden="true">{label}</span>
      </span>
    </span>
  );
}
