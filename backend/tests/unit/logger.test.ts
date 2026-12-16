import { Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/config/logger.js';

function capture() {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lines.push(chunk.toString());
      cb();
    },
  });
  return { logger: createLogger('info', stream), lines };
}

describe('logger redaction (§10.3)', () => {
  it('never writes the redacted fields at any of the first three levels', () => {
    const { logger, lines } = capture();
    logger.info({
      email: 'asha@example.com',
      description: 'UPI/coffee shop',
      amountMinor: -49_900,
      token: 'raw-token',
      user: { email: 'asha@example.com', password: 'blue-river-42' },
      req: { headers: { authorization: 'Bearer abc.def.ghi', cookie: 'kavo_rt=secret' } },
      requestId: 'req-1',
    });

    const out = lines.join('');
    for (const secret of [
      'asha@example.com',
      'UPI/coffee shop',
      '-49900',
      'raw-token',
      'blue-river-42',
      'abc.def.ghi',
      'kavo_rt=secret',
    ]) {
      expect(out).not.toContain(secret);
    }
    expect(out).toContain('req-1');
    expect(out).toContain('[REDACTED]');
  });
});
