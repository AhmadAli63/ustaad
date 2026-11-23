import { Router } from 'express';
import { z } from 'zod';
import { objectId } from '@ustaad/shared';
import { requireInternalKey } from '../middleware/auth.js';
import { body } from '../middleware/validate.js';
import { notify } from '../services/notifications.js';
import { User } from '../models/index.js';
import { hybridSearch } from '../services/search.js';
import { ingestMaterial } from '../workflows/ingest.js';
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
