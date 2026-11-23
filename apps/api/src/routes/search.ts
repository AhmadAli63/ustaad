import { Router } from 'express';
import { objectId, searchQuery } from '@ustaad/shared';
import { notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { query } from '../middleware/validate.js';
import { Chunk } from '../models/index.js';
import { assertCanUseOffering, assertUniversity, getOffering } from '../services/access.js';
import { hybridSearch, similarQuestions, topicFrequency } from '../services/search.js';

export const searchRouter = Router();

searchRouter.get('/search', aiLimiter, requireAuth, async (req, res) => {
  const q = query(req, searchQuery);
  const user = req.user!;
  const result = await hybridSearch(
    q.q,
    {
      universityId: user.role === 'admin' && !user.universityId ? undefined : String(user.universityId),
      courseId: q.courseId,
      teacherId: q.teacherId,
      kind: q.kind,
      examType: q.examType,
      year: q.year,
    },
    q.limit,
  );
  res.json(result);
});

searchRouter.get('/search/similar/:chunkId', aiLimiter, requireAuth, async (req, res) => {
  const id = objectId.parse(req.params.chunkId);
  const chunk = await Chunk.findById(id).select('universityId status').lean();
  if (!chunk || chunk.status !== 'approved') throw notFound('Question');
  assertUniversity(req.user!, chunk.universityId);
  res.json(await similarQuestions(id));
});

searchRouter.get('/offerings/:id/topic-frequency', requireAuth, async (req, res) => {
  const off = await getOffering(objectId.parse(req.params.id));
  await assertCanUseOffering(req.user!, off);
  res.json({ items: await topicFrequency(String(off.courseId), String(off.teacherId)) });
});

/** Chunk detail (for citation chips → open material at that question). */
searchRouter.get('/chunks/:id', requireAuth, async (req, res) => {
  const chunk = await Chunk.findById(objectId.parse(req.params.id)).lean();
  if (!chunk || chunk.status !== 'approved') throw notFound('Source');
  assertUniversity(req.user!, chunk.universityId);
  res.json({ chunk });
});
