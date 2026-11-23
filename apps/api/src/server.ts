import { env } from './config/env.js';
import { connectDb } from './db/connect.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';

async function main() {
  await connectDb();
  const app = createApp();
  app.listen(env.PORT, () => logger.info(`Ustaad API listening on :${env.PORT}`));
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
