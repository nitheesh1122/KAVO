import { createApp } from './app.js';
import { loadEnv } from './config/env.js';

const env = loadEnv();
const app = createApp();

app.listen(env.PORT, () => {
  // Replaced by the pino logger (§10.3) when observability lands.
  console.log(`Kavo API listening on port ${env.PORT} (${env.NODE_ENV})`);
});
