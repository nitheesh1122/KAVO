import type { Logger } from '../config/logger.js';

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
    logger.error({ err: err instanceof Error ? err.message : 'unknown' }, 'email send failed');
  }
}
