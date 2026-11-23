import { Router } from 'express';
import { objectId, resourceFeedbackInput, resourceInput, sessionStatusInput } from '@ustaad/shared';
import { notFound } from '../lib/errors.js';
import { weekStartOf } from '../lib/plan-alloc.js';
import { requireAuth } from '../middleware/auth.js';
import { body } from '../middleware/validate.js';
import { Course, Material, Offering, Resource, ResourceFeedback, StudyPlan } from '../models/index.js';
import { assertCanUseOffering, assertUniversity, getOffering } from '../services/access.js';
import { reasonText } from '../workflows/rankResources.js';
import { triggerPlan } from '../workflows/trigger.js';

export const planRouter = Router();

planRouter.get('/plan/current', requireAuth, async (req, res) => {
  const plan = await StudyPlan.findOne({ userId: req.user!._id, weekStart: weekStartOf(new Date()) }).lean();
  if (!plan) {
    res.json({ plan: null });
    return;
  }
  const offIds = [...new Set(plan.sessions.map((s) => String(s.offeringId)))];
  const offerings = await Offering.find({ _id: { $in: offIds } }).populate('courseId', 'code title').lean();
  const resources = await Resource.find({ _id: { $in: plan.sessions.flatMap((s) => s.resourceIds) } }).select('title url type').lean();
  const materials = await Material.find({ _id: { $in: plan.sessions.flatMap((s) => s.materialIds) } }).select('title kind').lean();
  res.json({
    plan: {
      ...plan,
      sessions: plan.sessions
        .slice()
        .sort((a, b) => new Date(a.day).getTime() - new Date(b.day).getTime() || String(a.startTime).localeCompare(String(b.startTime)))
        .map((s) => ({
          ...s,
          course: (offerings.find((o) => String(o._id) === String(s.offeringId))?.courseId as unknown as { code: string; title: string }) ?? null,
          resources: resources.filter((r) => s.resourceIds.some((id) => String(id) === String(r._id))),
          materials: materials.filter((m) => s.materialIds.some((id) => String(id) === String(m._id))),
        })),
    },
  });
});

planRouter.patch('/plan/sessions/:sessionId', requireAuth, async (req, res) => {
  const { status } = body(req, sessionStatusInput);
  const r = await StudyPlan.updateOne(
    { userId: req.user!._id, 'sessions._id': objectId.parse(req.params.sessionId) },
    { $set: { 'sessions.$.status': status } },
  );
  if (!r.matchedCount) throw notFound('Session');
  res.json({ ok: true });
});

planRouter.post('/plan/regenerate', requireAuth, async (req, res) => {
  const via = await triggerPlan(String(req.user!._id), 'manual');
  res.status(202).json({ ok: true, via });
});

// ---- resources
planRouter.get('/offerings/:id/resources', requireAuth, async (req, res) => {
  const off = await getOffering(objectId.parse(req.params.id));
  await assertCanUseOffering(req.user!, off);
  const items = await Resource.find({ courseId: off.courseId }).sort({ placeholder: 1, score: -1, createdAt: 1 }).limit(60).lean();
  const mine = await ResourceFeedback.find({ userId: req.user!._id, resourceId: { $in: items.map((i) => i._id) } }).lean();
  res.json({
    items: items.map((r) => ({
      ...r,
      reason: r.placeholder ? 'Placeholder: add a link' : reasonText(r.stats ?? { ratingsCount: 0, ratingAvg: 0, completions: 0, starts: 0, quizUplift: 0 }),
      myFeedback: mine.find((f) => String(f.resourceId) === String(r._id)) ?? null,
    })),
  });
});

planRouter.post('/resources', requireAuth, async (req, res) => {
  const input = body(req, resourceInput);
  const course = await Course.findById(input.courseId).lean();
  if (!course) throw notFound('Course');
  assertUniversity(req.user!, course.universityId);
  const r = await Resource.create({ ...input, addedBy: req.user!._id, source: 'user' });
  res.status(201).json({ resource: r.toObject() });
});

/** Opening a resource counts as a "start" (denominator of the completion rate). */
planRouter.post('/resources/:id/start', requireAuth, async (req, res) => {
  const id = objectId.parse(req.params.id);
  if (!(await Resource.exists({ _id: id }))) throw notFound('Resource');
  await ResourceFeedback.updateOne({ resourceId: id, userId: req.user!._id }, { $setOnInsert: { completed: false } }, { upsert: true });
  res.json({ ok: true });
});

planRouter.post('/resources/:id/feedback', requireAuth, async (req, res) => {
  const id = objectId.parse(req.params.id);
  const input = body(req, resourceFeedbackInput);
  if (!(await Resource.exists({ _id: id }))) throw notFound('Resource');
  await ResourceFeedback.updateOne({ resourceId: id, userId: req.user!._id }, { $set: input }, { upsert: true });
  res.json({ ok: true });
});
