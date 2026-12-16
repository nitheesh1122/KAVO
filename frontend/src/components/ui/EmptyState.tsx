import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { type BubbleTone, IconBubble } from './IconBubble';

export function EmptyState({
  icon,
  tone = 'emerald',
  title,
  children,
  action,
  headingLevel = 2,
}: {
  icon: LucideIcon;
  tone?: BubbleTone;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  /** Use 1 when the empty state is the whole page (e.g. 404). */
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2';
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center animate-fade-up">
      <IconBubble icon={icon} tone={tone} size="lg" />
      <Heading className="mt-4 text-lg font-bold text-kavo-navy">{title}</Heading>
      {children && <div className="mt-1.5 max-w-sm text-sm text-kavo-gray">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
