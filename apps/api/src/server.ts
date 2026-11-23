import { env } from './config/env.js';
import { connectDb } from './db/connect.js';
import { detectSearchCapabilities } from './db/indexes.js';
import { createApp } from './app.js';
import { logger } from './lib/logger.js';
import { startScheduler } from './workflows/scheduler.js';

async function main() {
  if (await connectDb()) {
    const caps = await detectSearchCapabilities();
    logger.info(caps.atlasSearch ? 'Atlas Search available ($vectorSearch + $search)' : 'Atlas Search unavailable: using $text + in-memory vectors');
  }
  const app = createApp();
  startScheduler();
  app.listen(env.PORT, () => logger.info(`Ustaad API listening on :${env.PORT}`));
}

main().catch((err) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
