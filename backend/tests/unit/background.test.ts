/** SEC-6 / PERF-5 (DECISIONS.md A26): background tasks and event-loop-friendly slicing. */
import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/config/logger.js';
import { createBackgroundTasks } from '../../src/services/background.js';
import { inSlices } from '../../src/services/concurrency.js';

const tick = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('background tasks', () => {
  it('returns at once and runs same-key tasks in submission order', async () => {
    const tasks = createBackgroundTasks(createLogger('silent'));
    const order: string[] = [];
    tasks.run('reset:u1', 'first', async () => {
      await tick(30);
      order.push('first');
    });
    tasks.run('reset:u1', 'second', async () => {
      order.push('second');
    });
    expect(order).toEqual([]); // run() never waits for the work
    await tasks.idle();
    expect(order).toEqual(['first', 'second']);
  });

  it('runs different keys independently', async () => {
    const tasks = createBackgroundTasks(createLogger('silent'));
    const order: string[] = [];
    tasks.run('a', 'slow', async () => {
      await tick(30);
      order.push('a');
    });
    tasks.run('b', 'fast', async () => {
      order.push('b');
    });
    await tasks.idle();
    expect(order).toEqual(['b', 'a']);
  });

  it('keeps going after a failed task', async () => {
    const tasks = createBackgroundTasks(createLogger('silent'));
    let ran = false;
    tasks.run('k', 'boom', () => Promise.reject(new Error('mail down')));
    tasks.run('k', 'next', async () => {
      ran = true;
    });
    await expect(tasks.idle()).resolves.toBeUndefined();
    expect(ran).toBe(true);
  });
});

describe('inSlices (PERF-5)', () => {
  it('gives the same ordered result as one call and lets other work run between slices', async () => {
    const items = Array.from({ length: 10 }, (_, i) => i);
    const events: string[] = [];
    const interleaved = new Promise<void>((resolve) =>
      setImmediate(() => {
        events.push('other');
        resolve();
      }),
    );
    const out = await inSlices(
      items,
      (slice) => {
        events.push(`slice:${String(slice[0])}`);
        return slice.map((n) => n * 2);
      },
      4,
    );
    await interleaved;
    expect(out).toEqual(items.map((n) => n * 2));
    expect(events[0]).toBe('slice:0');
    expect(events.indexOf('other')).toBeLessThan(events.indexOf('slice:8'));
  });
});
