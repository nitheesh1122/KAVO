import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

import { cn } from '../../lib/cn';
import { directionOf, formatInr } from '../../lib/format';

/**
 * A signed paise amount. Direction is carried by an arrow icon, a +/− sign and
 * screen-reader text as well as colour (§8.2: never colour alone). With
 * `hidden` (prefs.hideAmounts) the figure is masked and announced as hidden.
 */
export function CurrencyText({
  amountMinor,
  hidden = false,
  showIcon = true,
  className,
}: {
  amountMinor: number;
  hidden?: boolean;
  showIcon?: boolean;
  className?: string;
}) {
  const direction = directionOf(amountMinor);

  if (hidden) {
    return (
      <span className={cn('num inline-flex items-center gap-1 text-kavo-gray', className)}>
        <span aria-hidden="true">₹ ••••</span>
        <span className="sr-only">Amount hidden</span>
      </span>
    );
  }

  const tone =
    direction === 'credit'
      ? 'text-kavo-emerald-ink'
      : direction === 'debit'
        ? 'text-kavo-coral-ink'
        : 'text-kavo-ink';
  const sign = direction === 'credit' ? '+' : direction === 'debit' ? '−' : '';
  const Icon = direction === 'credit' ? ArrowUpRight : ArrowDownRight;

  return (
    <span className={cn('num inline-flex items-center gap-0.5 font-semibold', tone, className)}>
      {showIcon && direction !== 'zero' && <Icon aria-hidden="true" className="h-4 w-4" />}
      <span className="sr-only">
        {direction === 'credit' ? 'Money in: ' : direction === 'debit' ? 'Money out: ' : ''}
      </span>
      <span>
        <span aria-hidden="true">{sign}</span>
        {formatInr(amountMinor)}
      </span>
    </span>
  );
}
