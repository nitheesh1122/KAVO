import { type Logger, safeError } from '../config/logger.js';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

/** Provider interface (§3); the reset flow is the only sender in v1. */
export interface Mailer {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Development transport: prints the message to stdout so the reset link can be
 * followed locally. Rejected in production by env validation. It writes to the
 * console directly, never through the redacting logger, because the message is
 * the deliverable here.
 */
export function createConsoleMailer(from: string): Mailer {
  return {
    send(message) {
      console.log(
        `\n--- email (console transport) ---\nFrom: ${from}\nTo: ${message.to}\n` +
          `Subject: ${message.subject}\n\n${message.text}\n--- end email ---\n`,
      );
      return Promise.resolve();
    },
  };
}

/** Test/E2E transport: keeps messages in memory. */
export function createMemoryMailer(): Mailer & { outbox: EmailMessage[] } {
  const outbox: EmailMessage[] = [];
  return {
    outbox,
    send(message) {
      outbox.push(message);
      return Promise.resolve();
    },
  };
}

/** Sending is best-effort: a provider failure is logged, never surfaced to the caller. */
export async function sendSafely(mailer: Mailer, message: EmailMessage, logger: Logger) {
  try {
    await mailer.send(message);
  } catch (err) {
    logger.error({ err: safeError(err) }, 'email send failed');
  }
}

/** CRIT-1 groundwork (A29): how hard a send is retried before it counts as failed. */
export const EMAIL_RETRY = { attempts: 3, baseDelayMs: 1_000 } as const;

/**
 * Wraps any transport with retries and backoff (1 s, 2 s, …) and reports
 * retries and final failures as counts, never message content. Provider-neutral:
 * a real transport added later (CRIT-1) gets the same behaviour unchanged.
 * Sends run in the background (SEC-6), so retrying never delays a response.
 */
export function withRetries(
  mailer: Mailer,
  options: {
    logger: Logger;
    attempts?: number;
    baseDelayMs?: number;
    onRetry?: () => void;
    onFailure?: () => void;
  },
): Mailer {
  const attempts = options.attempts ?? EMAIL_RETRY.attempts;
  const baseDelayMs = options.baseDelayMs ?? EMAIL_RETRY.baseDelayMs;
  return {
    async send(message) {
      for (let attempt = 1; ; attempt++) {
        try {
          await mailer.send(message);
          return;
        } catch (err) {
          if (attempt >= attempts) {
            options.onFailure?.();
            throw err;
          }
          options.onRetry?.();
          options.logger.warn({ attempt, err: safeError(err) }, 'email send failed, retrying');
          await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** (attempt - 1)));
        }
      }
    },
  };
}
