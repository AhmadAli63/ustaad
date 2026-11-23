import type { Types } from 'mongoose';
import { Router } from 'express';
import { z } from 'zod';
import { createThreadInput, objectId, quizAttemptInput } from '@ustaad/shared';
import { llmAvailable } from '../ai/provider.js';
import { notConfigured, notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { body, query } from '../middleware/validate.js';
import { ChatThread, QuizAttempt } from '../models/index.js';
import { assertCanUseOffering, getOffering } from '../services/access.js';
import { assertTutorQuota, streamTutorReply, threadMessages, type TutorUIMessage } from '../services/tutor.js';

export const tutorRouter = Router();

async function ownThread(id: string, userId: Types.ObjectId) {
  const t = await ChatThread.findOne({ _id: objectId.parse(id), userId }).lean();
  if (!t) throw notFound('Chat');
  return t;
}

tutorRouter.post('/tutor/threads', requireAuth, async (req, res) => {
  const { offeringId, mode } = body(req, createThreadInput);
  await assertCanUseOffering(req.user!, await getOffering(offeringId));
  const t = await ChatThread.create({ userId: req.user!._id, offeringId, mode });
  res.status(201).json({ thread: t.toObject() });
});

tutorRouter.get('/tutor/threads', requireAuth, async (req, res) => {
  const { offeringId } = query(req, z.object({ offeringId: objectId.optional() }));
  const items = await ChatThread.find({ userId: req.user!._id, ...(offeringId ? { offeringId } : {}) })
    .sort({ updatedAt: -1 })
    .limit(50)
    .lean();
  res.json({ items });
});

tutorRouter.get('/tutor/threads/:id/messages', requireAuth, async (req, res) => {
  const t = await ownThread(String(req.params.id), req.user!._id);
  res.json({ thread: t, messages: await threadMessages(String(t._id)) });
});

tutorRouter.patch('/tutor/threads/:id', requireAuth, async (req, res) => {
  const { mode } = body(req, createThreadInput.pick({ mode: true }));
  const t = await ownThread(String(req.params.id), req.user!._id);
  await ChatThread.updateOne({ _id: t._id }, { mode });
  res.json({ ok: true });
});

const chatBody = z.object({
  message: z.object({
    id: z.string().optional(),
    role: z.literal('user'),
    parts: z.array(z.object({ type: z.string(), text: z.string().optional() }).loose()).min(1),
  }),
});

tutorRouter.post('/tutor/threads/:id/chat', aiLimiter, requireAuth, async (req, res) => {
  const t = await ownThread(String(req.params.id), req.user!._id);
  if (!llmAvailable()) throw notConfigured('llm');
  await assertTutorQuota(req.user!._id);
  const { message } = body(req, chatBody);
  await streamTutorReply({ user: req.user!, threadId: String(t._id), message: { id: message.id ?? 'new', ...message } as TutorUIMessage, res });
});

tutorRouter.post('/quiz/attempts', requireAuth, async (req, res) => {
  const input = body(req, quizAttemptInput);
  await assertCanUseOffering(req.user!, await getOffering(input.offeringId));
  const correct = input.questions.filter((q) => q.correct).length;
  const attempt = await QuizAttempt.create({
    userId: req.user!._id,
    ...input,
    score: Math.round((correct / input.questions.length) * 100),
  });
  res.status(201).json({ attempt: attempt.toObject() });
});
