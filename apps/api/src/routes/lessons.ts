import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { createLessonInput, objectId } from '@ustaad/shared';
import { env } from '../config/env.js';
import { conflict, notFound } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { body, query } from '../middleware/validate.js';
import { Course, Lesson, Teacher, type LessonDoc } from '../models/index.js';
import { assertCanUseOffering, getOffering } from '../services/access.js';
import { assertLessonQuota, decideLessonMode, endLesson, minutesUsedToday } from '../services/lessons.js';
import { assertLiveKit, ensureAgentDispatched, lessonToken, type DispatchMetadata } from '../services/livekit.js';

export const lessonsRouter = Router();

function metadataOf(l: LessonDoc & { _id: Types.ObjectId }, user: { name: string; semester?: number | null }): DispatchMetadata {
  return { lessonId: String(l._id), topic: l.topic, studentName: user.name, semester: user.semester, mode: l.mode as DispatchMetadata['mode'] };
}

lessonsRouter.post('/lessons', aiLimiter, requireAuth, async (req, res) => {
  const input = body(req, createLessonInput);
  const user = req.user!;
  assertLiveKit();
  const offering = await getOffering(input.offeringId);
  await assertCanUseOffering(user, offering);
  const mode = await decideLessonMode(offering.teacherId);
  const maxMinutes = await assertLessonQuota(user._id, Math.min(input.minutes ?? env.LESSON_MAX_MINUTES, env.LESSON_MAX_MINUTES));

  const lesson = new Lesson({
    userId: user._id,
    teacherId: offering.teacherId,
    offeringId: offering._id,
    topic: input.topic,
    status: 'starting',
    mode,
    maxMinutes,
  });
  lesson.roomName = `lesson_${lesson._id}`;
  await lesson.save();

  const participantToken = await lessonToken({
    userId: String(user._id),
    name: user.name,
    roomName: lesson.roomName,
    metadata: metadataOf(lesson.toObject() as never, user),
    dispatch: true,
  });
  res.status(201).json({ serverUrl: env.LIVEKIT_URL, participantToken, roomName: lesson.roomName, lessonId: String(lesson._id), mode, maxMinutes });
});

/** Reconnect: fresh token; re-dispatch the agent if the room exists without one. */
lessonsRouter.post('/lessons/:id/token', requireAuth, async (req, res) => {
  const lesson = await Lesson.findOne({ _id: objectId.parse(req.params.id), userId: req.user!._id }).lean<LessonDoc & { _id: Types.ObjectId }>();
  if (!lesson) throw notFound('Lesson');
  if (!['starting', 'live'].includes(lesson.status)) throw conflict('This lesson has ended.', 'lesson_ended');
  const meta = metadataOf(lesson, req.user!);
  const dispatch = await ensureAgentDispatched(lesson.roomName, meta);
  const participantToken = await lessonToken({
    userId: String(req.user!._id),
    name: req.user!.name,
    roomName: lesson.roomName,
    metadata: meta,
    dispatch: dispatch === 'room-will-be-created',
  });
  res.json({ serverUrl: env.LIVEKIT_URL, participantToken, roomName: lesson.roomName, lessonId: String(lesson._id), mode: lesson.mode, maxMinutes: lesson.maxMinutes });
});

lessonsRouter.get('/lessons', requireAuth, async (req, res) => {
  query(req, z.object({ mine: z.string().optional() }));
  const items = await Lesson.find({ userId: req.user!._id })
    .select('-transcript')
    .populate('teacherId', 'name title')
    .populate({ path: 'offeringId', select: 'courseId', populate: { path: 'courseId', select: 'code title' } })
    .populate('quiz', 'score')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  res.json({ items, minutesUsedToday: Math.round(await minutesUsedToday(req.user!._id)), dailyMinutes: env.LESSON_DAILY_MINUTES_PER_STUDENT, maxMinutes: env.LESSON_MAX_MINUTES });
});

lessonsRouter.get('/lessons/:id', requireAuth, async (req, res) => {
  const lesson = await Lesson.findOne({ _id: objectId.parse(req.params.id), userId: req.user!._id }).populate('quiz', 'score questions').lean();
  if (!lesson) throw notFound('Lesson');
  const [teacher, offering] = await Promise.all([Teacher.findById(lesson.teacherId).select('name title photoUrl').lean(), getOffering(lesson.offeringId)]);
  const course = await Course.findById(offering.courseId).select('code title').lean();
  res.json({ lesson, teacher, course });
});

lessonsRouter.post('/lessons/:id/end', requireAuth, async (req, res) => {
  const lesson = await Lesson.findOne({ _id: objectId.parse(req.params.id), userId: req.user!._id }).lean<LessonDoc & { _id: Types.ObjectId }>();
  if (!lesson) throw notFound('Lesson');
  await endLesson(lesson, 'student');
  res.json({ lesson: await Lesson.findById(lesson._id).lean() });
});
