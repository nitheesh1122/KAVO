import { createApp } from './app.js';
import { connectDb } from './config/db.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { createConsoleMailer } from './services/email.js';
import { loadJevConfig } from './services/jev/config.js';
import { createDecisionLayer } from './services/jev/decisionLayer.js';

const env = loadEnv();
const logger = createLogger(env.LOG_LEVEL);

await connectDb(env.MONGODB_URI);

const decisionLayer = createDecisionLayer({ config: loadJevConfig(), logger });
await decisionLayer.init();

const app = createApp({
  env,
  logger,
  mailer: createConsoleMailer(env.EMAIL_FROM),
  decisionLayer,
});

app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV, jev: decisionLayer.breakerStatus() },
    'Kavo API listening',
  );
});
