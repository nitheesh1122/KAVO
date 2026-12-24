import { monitorEventLoopDelay } from 'node:perf_hooks';

/**
 * Minimal in-process metrics registry (OBS-1, DECISIONS.md A29) rendered in the
 * Prometheus text format, so any scraper can collect it later without a new
 * dependency now. Labels are low-cardinality by construction (route patterns,
 * status classes); no user data is ever a label.
 */
type Labels = Record<string, string>;

const escapeLabel = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
const labelText = (labels: Labels) => {
  const entries = Object.entries(labels);
  return entries.length === 0
    ? ''
    : `{${entries.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(',')}}`;
};
const keyOf = (labels: Labels) => JSON.stringify(Object.entries(labels).sort());

export const HTTP_BUCKETS_S = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10] as const;

export function createMetricsRegistry() {
  const counters = new Map<
    string,
    { help: string; values: Map<string, { labels: Labels; n: number }> }
  >();
  const histograms = new Map<
    string,
    {
      help: string;
      buckets: readonly number[];
      values: Map<string, { labels: Labels; counts: number[]; sum: number; n: number }>;
    }
  >();
  const gauges = new Map<string, { help: string; read: () => number }>();
  const loopDelay = monitorEventLoopDelay({ resolution: 20 });
  loopDelay.enable();

  const registry = {
    counter(name: string, help: string) {
      if (!counters.has(name)) counters.set(name, { help, values: new Map() });
      return {
        inc(labels: Labels = {}, by = 1) {
          const values = counters.get(name)?.values;
          if (!values) return;
          const key = keyOf(labels);
          const entry = values.get(key) ?? { labels, n: 0 };
          entry.n += by;
          values.set(key, entry);
        },
      };
    },

    histogram(name: string, help: string, buckets: readonly number[] = HTTP_BUCKETS_S) {
      if (!histograms.has(name)) histograms.set(name, { help, buckets, values: new Map() });
      return {
        observe(labels: Labels, value: number) {
          const h = histograms.get(name);
          if (!h) return;
          const key = keyOf(labels);
          const entry = h.values.get(key) ?? {
            labels,
            counts: h.buckets.map(() => 0),
            sum: 0,
            n: 0,
          };
          h.buckets.forEach((b, i) => {
            if (value <= b) entry.counts[i] = (entry.counts[i] ?? 0) + 1;
          });
          entry.sum += value;
          entry.n += 1;
          h.values.set(key, entry);
        },
      };
    },

    /** A value read at scrape time, such as a queue length. */
    gauge(name: string, help: string, read: () => number) {
      gauges.set(name, { help, read });
    },

    render(): string {
      const out: string[] = [];
      for (const [name, c] of counters) {
        out.push(`# HELP ${name} ${c.help}`, `# TYPE ${name} counter`);
        for (const { labels, n } of c.values.values()) out.push(`${name}${labelText(labels)} ${n}`);
      }
      for (const [name, h] of histograms) {
        out.push(`# HELP ${name} ${h.help}`, `# TYPE ${name} histogram`);
        for (const { labels, counts, sum, n } of h.values.values()) {
          h.buckets.forEach((b, i) => {
            out.push(`${name}_bucket${labelText({ ...labels, le: String(b) })} ${counts[i] ?? 0}`);
          });
          out.push(`${name}_bucket${labelText({ ...labels, le: '+Inf' })} ${n}`);
          out.push(
            `${name}_sum${labelText(labels)} ${sum}`,
            `${name}_count${labelText(labels)} ${n}`,
          );
        }
      }
      const builtIn: [string, string, number][] = [
        ['process_uptime_seconds', 'Seconds since the process started', process.uptime()],
        ['process_resident_memory_bytes', 'Resident memory', process.memoryUsage().rss],
        ['nodejs_heap_used_bytes', 'V8 heap in use', process.memoryUsage().heapUsed],
        [
          'nodejs_eventloop_lag_p99_seconds',
          'Event-loop delay, 99th percentile',
          loopDelay.percentile(99) / 1e9,
        ],
      ];
      for (const [name, help, value] of [
        ...builtIn,
        ...[...gauges].map(([n, g]) => [n, g.help, g.read()] as [string, string, number]),
      ]) {
        out.push(`# HELP ${name} ${help}`, `# TYPE ${name} gauge`, `${name} ${value}`);
      }
      return `${out.join('\n')}\n`;
    },
  };
  return registry;
}

export type MetricsRegistry = ReturnType<typeof createMetricsRegistry>;
