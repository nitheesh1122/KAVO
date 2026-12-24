import { type Logger, safeError } from '../config/logger.js';

/**
 * Fire-and-forget work that must not hold up a response, such as a reset email,
 * whose timing would otherwise reveal whether an account exists (SEC-6). Tasks
 * that share a key run one after another in submission order, so two quick
 * reset requests can't interleave their token writes. `idle()` resolves once
 * nothing is running, which tests and graceful shutdown use.
 */
export function createBackgroundTasks(logger: Logger) {
  const tails = new Map<string, Promise<void>>();
  const running = new Set<Promise<void>>();

  return {
    run(key: string, label: string, task: () => Promise<void>): void {
      const previous = tails.get(key) ?? Promise.resolve();
      const current = previous.then(task).catch((err: unknown) => {
        logger.error({ err: safeError(err), task: label }, 'background task failed');
      });
      tails.set(key, current);
      running.add(current);
      void current.finally(() => {
        running.delete(current);
        if (tails.get(key) === current) tails.delete(key);
      });
    },

    async idle(): Promise<void> {
      while (running.size > 0) await Promise.all([...running]);
    },
  };
}

export type BackgroundTasks = ReturnType<typeof createBackgroundTasks>;
