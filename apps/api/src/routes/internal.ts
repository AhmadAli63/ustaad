import { Router } from 'express';
import { z } from 'zod';
import { objectId } from '@ustaad/shared';
import { requireInternalKey } from '../middleware/auth.js';
import { body } from '../middleware/validate.js';
import { notify } from '../services/notifications.js';
import { User } from '../models/index.js';
import { hybridSearch } from '../services/search.js';
import { handleInbound } from '../services/whatsapp.js';
import { ingestMaterial } from '../workflows/ingest.js';
import { buildPlan, replanSweep } from '../workflows/plan.js';
import { rankResources } from '../workflows/rankResources.js';
import { weeklyReport } from '../workflows/weeklyReport.js';
import { runWorkflow, type Trigger } from '../workflows/run.js';
import { internalLessonsRouter } from './internal-lessons.js';

export const internalRouter = Router();
internalRouter.use(requireInternalKey);
internalRouter.use(internalLessonsRouter);

const triggerOf = (req: { header: (n: string) => string | undefined }): Trigger =>
  (req.header('x-trigger') as Trigger) === 'cron' ? 'cron' : 'n8n';

internalRouter.get('/ping', (_req, res) => {
  res.json({ ok: true });
});

internalRouter.post('/workflows/ingest/:materialId', async (req, res) => {
  const id = objectId.parse(req.params.materialId);
  const r = await runWorkflow('ingest', triggerOf(req), { materialId: id }, () => ingestMaterial(id), `ingest:${id}`);
  res.status(r.status === 'error' ? 500 : 200).json(r);
});

internalRouter.post('/workflows/plan/:userId', async (req, res) => {
  const id = objectId.parse(req.params.userId);
  const { reason } = body(req, z.object({ reason: z.enum(['onboarding', 'profile_change', 'rebalance', 'manual']).default('manual') }));
  const r = await runWorkflow('plan', triggerOf(req), { userId: id, reason }, () => buildPlan(id, reason), `plan:${id}`);
  res.status(r.status === 'error' ? 500 : 200).json(r);
});

internalRouter.post('/workflows/replan-sweep', async (req, res) => {
  const r = await runWorkflow('plan', triggerOf(req), { sweep: true }, () => replanSweep(), 'replan-sweep');
  res.status(r.status === 'error' ? 500 : 200).json(r);
});

internalRouter.post('/workflows/rank-resources', async (req, res) => {
  const r = await runWorkflow('rank', triggerOf(req), {}, () => rankResources(), 'rank');
  res.status(r.status === 'error' ? 500 : 200).json(r);
});

internalRouter.post('/workflows/weekly-report', async (req, res) => {
  const r = await runWorkflow('weekly_report', triggerOf(req), {}, () => weeklyReport(), 'weekly-report');
  res.status(r.status === 'error' ? 500 : 200).json(r);
});

/** n8n calls this when a workflow fails so admins get a notification. */
internalRouter.post('/notify-admins', async (req, res) => {
  const { title, body: text } = body(req, z.object({ title: z.string().max(200), body: z.string().max(2000).default('') }));
  const admins = await User.find({ role: 'admin' }).select('_id').lean();
  await Promise.all(admins.map((a) => notify(a._id, { type: 'workflow_error', title, body: text, link: '/admin' })));
  res.json({ notified: admins.length });
});

internalRouter.post('/search', async (req, res) => {
  const input = body(
    req,
    z.object({ query: z.string().min(1).max(500), courseId: objectId, teacherId: objectId, limit: z.number().int().min(1).max(20).default(6) }),
  );
  const r = await hybridSearch(input.query, { courseId: input.courseId, teacherId: input.teacherId }, input.limit, { parse: false });
  res.json({
    chunks: r.results.map((c) => ({ chunkId: c.chunkId, sourceLabel: c.sourceLabel, text: c.text, kind: c.kind, year: c.year, examType: c.examType })),
  });
});

/**
 * n8n's "WhatsApp tutor" workflow calls this for each incoming WhatsApp message (from Chatwoot's agent bot).
 * Returns the reply text and whether to hand the conversation to a human in Chatwoot.
 */
internalRouter.post('/whatsapp/inbound', async (req, res) => {
  const input = body(
    req,
    z.object({
      phone: z.string().max(40).nullish(),
      identifier: z.string().max(200).nullish(),
      name: z.string().max(200).nullish(),
      text: z.string().max(10000).default(''),
      conversationId: z.coerce.number().int().nullish(),
    }),
  );
  res.json(await handleInbound(input));
});
