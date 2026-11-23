import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { runWorkflow } from './run.js';
import { ingestMaterial } from './ingest.js';
import { buildPlan, type PlanReason } from './plan.js';

async function callN8n(path: string, payload: unknown): Promise<boolean> {
  if (!env.N8N_BASE_URL) return false;
  try {
    const res = await fetch(`${env.N8N_BASE_URL.replace(/\/$/, '')}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`n8n responded ${res.status}`);
    return true;
  } catch (err) {
    logger.warn({ err, path }, 'n8n webhook failed; running workflow in-process instead');
    return false;
  }
}

/** Tests set this to run workflows synchronously and skip n8n. */
export const triggerOptions = { inline: false };

export async function triggerIngest(materialId: string) {
  if (!triggerOptions.inline && (await callN8n(env.N8N_WEBHOOK_INGEST, { materialId }))) return 'n8n';
  const job = runWorkflow('ingest', 'manual', { materialId }, () => ingestMaterial(materialId), `ingest:${materialId}`);
  if (triggerOptions.inline) await job;
  else void job;
  return 'inline';
}

export async function triggerPlan(userId: string, reason: PlanReason) {
  if (!triggerOptions.inline && (await callN8n(env.N8N_WEBHOOK_PLAN, { userId, reason }))) return 'n8n';
  const job = runWorkflow('plan', 'manual', { userId, reason }, () => buildPlan(userId, reason), `plan:${userId}`);
  if (triggerOptions.inline) await job;
  else void job;
  return 'inline';
}
