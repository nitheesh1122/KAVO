import type { Response } from 'supertest';

import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/config/logger.js';
import { createMemoryMailer } from '../../src/services/email.js';
import { testEnv } from './env.js';

export function buildTestApp(envOverrides: Record<string, string> = {}) {
  const env = testEnv(envOverrides);
  const mailer = createMemoryMailer();
  const app = createApp({
    env,
    logger: createLogger('silent'),
    mailer,
    decisionLayer: { breakerStatus: () => 'unconfigured' },
  });
  return { app, env, mailer };
}

export interface ParsedCookie {
  name: string;
  value: string;
  attributes: Record<string, string | true>;
}

export function getCookies(res: Response): ParsedCookie[] {
  const header = res.headers['set-cookie'] as string[] | string | undefined;
  const lines = header === undefined ? [] : Array.isArray(header) ? header : [header];
  return lines.map((line) => {
    const [pair = '', ...attrs] = line.split(';').map((p) => p.trim());
    const eq = pair.indexOf('=');
    const attributes: Record<string, string | true> = {};
    for (const attr of attrs) {
      const i = attr.indexOf('=');
      if (i === -1) attributes[attr.toLowerCase()] = true;
      else attributes[attr.slice(0, i).toLowerCase()] = attr.slice(i + 1);
    }
    return { name: pair.slice(0, eq), value: decodeURIComponent(pair.slice(eq + 1)), attributes };
  });
}

export function getCookie(res: Response, name: string): ParsedCookie | undefined {
  return getCookies(res).find((c) => c.name === name);
}
