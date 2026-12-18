import type { TrendPoint } from '@kavo/shared';
import { useEffect, useRef, useState } from 'react';

import { formatInr, formatInrCompact, formatMonth } from '../../lib/format';

const H = 240;
const PAD = { top: 16, right: 16, bottom: 32, left: 56 };
const PLOT_H = H - PAD.top - PAD.bottom;
/** Drawn at the on-screen width so axis text stays 12px on phones and desktops alike. */
const FALLBACK_WIDTH = 640;

function useWidth() {
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Validated pair (dataviz check: CVD ΔE 8.4, contrast ≥3:1); spending is also dashed. */
const SERIES = [
  { key: 'income', label: 'Income', color: '#047857', dash: undefined },
  { key: 'spending', label: 'Spending', color: '#B91C1C', dash: '6 4' },
] as const;

/** A "nice" axis ceiling: 1, 2 or 5 × a power of ten, in paise. */
function niceCeiling(max: number): number {
  if (max <= 0) return 100_00;
  const exponent = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((m) => m * exponent >= max) ?? 10;
  return step * exponent;
}

/**
 * 6-month trend (§8.2) of income and spending on one axis. Hover or focus a
 * month for its exact figures; "Show as table" gives every value as text.
 * Scaling here is drawing only — the figures themselves come from the server.
 */
export function TrendChart({ data }: { data: TrendPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const { ref, width: W } = useWidth();
  const PLOT_W = W - PAD.left - PAD.right;
  const values = data.map((p) => ({ income: p.incomeMinor, spending: Math.abs(p.expenseMinor) }));
  const ceiling = niceCeiling(Math.max(0, ...values.flatMap((v) => [v.income, v.spending])));
  const step = data.length > 1 ? PLOT_W / (data.length - 1) : 0;
  const x = (i: number) => PAD.left + (data.length > 1 ? i * step : PLOT_W / 2);
  const y = (v: number) => PAD.top + PLOT_H - (v / ceiling) * PLOT_H;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * ceiling);
  const label = (p: TrendPoint) => formatMonth(p.year, p.month, true);
  const current = active === null ? null : data[active];
  const currentValues = active === null ? null : values[active];

  return (
    <div>
      <ul aria-label="Legend" className="flex flex-wrap gap-4 text-sm text-kavo-ink">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <svg aria-hidden="true" width="24" height="8">
              <line
                x1="0"
                y1="4"
                x2="24"
                y2="4"
                stroke={s.color}
                strokeWidth="2"
                strokeDasharray={s.dash}
              />
            </svg>
            {s.label}
          </li>
        ))}
      </ul>

      <div ref={ref} className="relative mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          className="block max-w-full"
          role="group"
          aria-label="Income and spending by month"
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
                stroke="#E5E7EB"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 8}
                y={y(t)}
                textAnchor="end"
                dominantBaseline="middle"
                className="fill-kavo-gray text-[12px]"
              >
                {formatInrCompact(t)}
              </text>
            </g>
          ))}
          {data.map((p, i) => (
            <text
              key={`${p.year}-${p.month}`}
              x={x(i)}
              y={H - 10}
              textAnchor="middle"
              className="fill-kavo-gray text-[12px]"
            >
              {formatMonth(p.year, p.month)}
            </text>
          ))}

          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
              stroke="#6B7280"
              strokeWidth="1"
            />
          )}

          {SERIES.map((s) => (
            <g key={s.key}>
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray={s.dash}
                points={values.map((v, i) => `${x(i)},${y(v[s.key])}`).join(' ')}
              />
              {values.map((v, i) => (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(v[s.key])}
                  r={active === i ? 5 : 3.5}
                  fill={s.color}
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              ))}
            </g>
          ))}

          {/* Hit targets: one full-height column per month, larger than the marks. */}
          {data.map((p, i) => (
            <rect
              key={`hit-${p.year}-${p.month}`}
              x={x(i) - (step || PLOT_W) / 2}
              y={PAD.top}
              width={step || PLOT_W}
              height={PLOT_H}
              fill="transparent"
              tabIndex={0}
              role="img"
              aria-label={`${label(p)}: income ${formatInr(p.incomeMinor)}, spending ${formatInr(p.expenseMinor)}`}
              onPointerMove={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="cursor-crosshair outline-none focus-visible:stroke-kavo-blue-ink focus-visible:stroke-2"
            />
          ))}
        </svg>

        {current && currentValues && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 w-max rounded-input border border-kavo-border bg-white px-3 py-2 text-sm shadow-md"
            // Beside the hairline, on the side with more room, so the point stays visible.
            style={{
              left: x(active),
              transform: x(active) > W / 2 ? 'translateX(calc(-100% - 10px))' : 'translateX(10px)',
            }}
          >
            <p className="font-semibold text-kavo-ink">{label(current)}</p>
            {SERIES.map((s) => (
              <p key={s.key} className="flex items-center gap-2 text-kavo-ink">
                <svg aria-hidden="true" width="14" height="8">
                  <line
                    x1="0"
                    y1="4"
                    x2="14"
                    y2="4"
                    stroke={s.color}
                    strokeWidth="2"
                    strokeDasharray={s.dash}
                  />
                </svg>
                <span className="num font-semibold">{formatInr(currentValues[s.key])}</span>
                <span className="text-kavo-gray">{s.label}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-kavo-blue-ink">Show as table</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="min-w-full text-left">
            <thead className="text-kavo-gray">
              <tr>
                <th scope="col" className="py-1 pr-4 font-semibold">
                  Month
                </th>
                <th scope="col" className="py-1 pr-4 text-right font-semibold">
                  Income
                </th>
                <th scope="col" className="py-1 text-right font-semibold">
                  Spending
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={`${p.year}-${p.month}`} className="border-t border-kavo-border">
                  <th scope="row" className="py-1 pr-4 font-normal text-kavo-ink">
                    {label(p)}
                  </th>
                  <td className="num py-1 pr-4 text-right">{formatInr(p.incomeMinor)}</td>
                  <td className="num py-1 text-right">{formatInr(p.expenseMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
