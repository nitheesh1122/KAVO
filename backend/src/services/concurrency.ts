import { setImmediate as nextTurn } from 'node:timers/promises';

/**
 * Runs `fn` over `items` with at most `limit` calls in flight and returns the
 * results in input order (PERF-4). Used for independent per-row database writes
 * that need their own result, where one bulk write could not report it per row.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T, index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

/** Groups items by a key in one linear pass (SMELL-4: no array copy per insert). */
export function groupBy<T, K>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/** Rows handled between event-loop yields in long synchronous loops (PERF-5). */
export const YIELD_EVERY = 2000;

/**
 * Applies a synchronous, row-independent `fn` slice by slice, yielding to the
 * event loop between slices so a large upload job can't stall requests
 * (PERF-5). Results come back in input order, exactly as one call would give.
 */
export async function inSlices<T, R>(
  items: readonly T[],
  fn: (slice: T[]) => R[],
  size = YIELD_EVERY,
): Promise<R[]> {
  const out: R[] = [];
  for (let start = 0; start < items.length; start += size) {
    if (start > 0) await nextTurn();
    for (const r of fn(items.slice(start, start + size))) out.push(r);
  }
  return out;
}
