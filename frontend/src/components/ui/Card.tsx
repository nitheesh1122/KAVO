import type { HTMLAttributes } from 'react';

import { cn } from '../../lib/cn';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-card border border-kavo-border bg-white p-5 shadow-sm sm:p-6',
        className,
      )}
      {...rest}
    />
  );
}
