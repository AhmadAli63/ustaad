import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

/** Emails (verification codes, notices) are written to the API log; in development they are also printed. */
export async function sendEmail(to: string, subject: string, text: string): Promise<{ delivered: boolean }> {
  logger.info({ to, subject }, `[email:console]\n${text}`);
  if (env.NODE_ENV === 'development') console.log(`\n=== EMAIL to ${to}: ${subject}\n${text}\n===\n`);
  return { delivered: false };
}
