import cron from 'node-cron';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { sweepLessons } from '../services/lessons.js';
import { replanSweep } from './plan.js';
import { rankResources } from './rankResources.js';
import { runWorkflow } from './run.js';
import { weeklyReport } from './weeklyReport.js';

const TZ = 'Asia/Karachi';

/**
 * In-process fallback for n8n: when N8N_BASE_URL is empty, run the same jobs on the same schedule.
 * The lesson safety sweep always runs here (it is housekeeping, not a user-facing workflow).
 */
export function startScheduler() {
  if (env.DISABLE_SCHEDULER) return;
  cron.schedule('* * * * *', () => void sweepLessons().catch((err) => logger.error({ err }, 'Lesson sweep failed')), { timezone: TZ });

  if (env.N8N_BASE_URL) {
    logger.info('n8n configured: nightly/weekly workflows are triggered by n8n');
    return;
  }
  logger.info('N8N_BASE_URL empty: using node-cron for nightly (02:00) and weekly (Sun 18:00) workflows');
  cron.schedule(
    '0 2 * * *',
    async () => {
      await runWorkflow('rank', 'cron', {}, () => rankResources(), 'rank');
      await runWorkflow('plan', 'cron', { sweep: true }, () => replanSweep(), 'replan-sweep');
    },
    { timezone: TZ },
  );
  cron.schedule('0 18 * * 0', () => void runWorkflow('weekly_report', 'cron', {}, () => weeklyReport(), 'weekly-report'), { timezone: TZ });
}
