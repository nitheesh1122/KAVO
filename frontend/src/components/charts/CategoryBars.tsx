import type { CategoryTotal } from '@kavo/shared';

import { formatInr } from '../../lib/format';

const pctFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

/**
 * Spending by category (§8.2) as one-hue horizontal bars, largest first. Every
 * bar is labelled with its category, amount and share in text, so the list
 * itself is the table view; the share comes from the server (basis points).
 */
export function CategoryBars({ data }: { data: CategoryTotal[] }) {
  return (
    <ul aria-label="Spending by category" className="space-y-3">
      {data.map((c) => (
        <li key={c.category}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-semibold text-kavo-ink">{c.category}</span>
            <span className="num shrink-0 text-kavo-ink">
              {formatInr(c.totalMinor)}
              <span className="ml-1.5 text-kavo-gray">{pctFmt.format(c.shareBp / 100)}%</span>
            </span>
          </div>
          <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-slate-100">
            <div
              className="h-2 rounded-full bg-kavo-blue"
              style={{ width: `${Math.max(c.shareBp / 100, 0.5)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
