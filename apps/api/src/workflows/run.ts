import type { WorkflowName } from '@ustaad/shared';
import { logger } from '../lib/logger.js';
import { WorkflowRun } from '../models/index.js';

export type Trigger = 'n8n' | 'cron' | 'manual';

/**
 * Wraps a workflow in a WorkflowRun record (running → ok/error).
 * If `key` is given and a run with that key is already running, the duplicate is skipped (safe for n8n retries).
 */
export async function runWorkflow<T>(
  workflow: WorkflowName,
  trigger: Trigger,
  input: unknown,
  fn: () => Promise<T>,
  key?: string,
): Promise<{ runId: string; status: 'ok' | 'error' | 'skipped'; output?: T; error?: string }> {
  if (key) {
    const busy = await WorkflowRun.findOne({
      key,
      status: 'running',
      startedAt: { $gt: new Date(Date.now() - 10 * 60_000) },
    }).lean();
    if (busy) return { runId: String(busy._id), status: 'skipped' };
  }
  const run = await WorkflowRun.create({ workflow, trigger, input, key, status: 'running', startedAt: new Date() });
  try {
    const output = await fn();
    await WorkflowRun.updateOne({ _id: run._id }, { status: 'ok', output: summarize(output), finishedAt: new Date() });
    return { runId: String(run._id), status: 'ok', output };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err, workflow }, 'Workflow failed');
    await WorkflowRun.updateOne({ _id: run._id }, { status: 'error', error: message, finishedAt: new Date() });
    return { runId: String(run._id), status: 'error', error: message };
  }
}

function summarize(v: unknown) {
  try {
    const s = JSON.stringify(v ?? null);
    return s.length > 20_000 ? { truncated: true, preview: s.slice(0, 2000) } : JSON.parse(s);
  } catch {
    return null;
  }
}
