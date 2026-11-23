import { Resend } from 'resend';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

let client: Resend | null = null;

export async function sendEmail(to: string, subject: string, text: string): Promise<{ delivered: boolean }> {
  if (!env.RESEND_API_KEY) {
    logger.info({ to, subject }, `[email:console]\n${text}`);
    if (env.NODE_ENV === 'development') console.log(`\n=== EMAIL to ${to}: ${subject}\n${text}\n===\n`);
    return { delivered: false };
  }
  client ??= new Resend(env.RESEND_API_KEY);
  const { error } = await client.emails.send({ from: env.EMAIL_FROM, to, subject, text });
  if (error) {
    logger.error({ error, to }, 'Resend failed');
    return { delivered: false };
  }
  return { delivered: true };
}
