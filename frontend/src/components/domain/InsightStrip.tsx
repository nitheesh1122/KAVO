import type { Insight } from '@kavo/shared';
import { Minus, Sparkle, TrendingDown, TrendingUp } from 'lucide-react';

/**
 * §8.2 insight strip: plain month-on-month comparisons computed by the server
 * (decision 19). The direction is in the words and the icon, never colour
 * alone, and the copy never implies an AI judgment.
 */
export function InsightStrip({ insights }: { insights: Insight[] }) {
  if (insights.length === 0) return null;
  return (
    <ul aria-label="This month at a glance" className="flex flex-wrap gap-2">
      {insights.map((insight) => {
        const Icon =
          insight.deltaPct === null
            ? Sparkle
            : insight.deltaPct > 0
              ? TrendingUp
              : insight.deltaPct < 0
                ? TrendingDown
                : Minus;
        return (
          <li
            key={insight.text}
            className="inline-flex items-center gap-2 rounded-full border border-kavo-border bg-white px-3.5 py-1.5 text-sm font-semibold text-kavo-ink shadow-sm"
          >
            <Icon aria-hidden="true" className="h-4 w-4 text-kavo-navy-soft" />
            {insight.text}
          </li>
        );
      })}
    </ul>
  );
}
