import { Router } from 'express';
import type { Types } from 'mongoose';
import { z } from 'zod';
import { objectId } from '@ustaad/shared';
import { env } from '../config/env.js';
import { notFound } from '../lib/errors.js';
import { body } from '../middleware/validate.js';
import { Course, Lesson, QuizAttempt, Teacher, TeacherAvatar, University, User, type LessonDoc } from '../models/index.js';
import { getOffering } from '../services/access.js';
import { endLesson } from '../services/lessons.js';
import { hybridSearch, topicFrequency } from '../services/search.js';
import { signedUrl } from '../services/storage.js';

export const internalLessonsRouter = Router();
const MAX_CONTEXT_BYTES = 30_000;

/** Everything the agent needs (Section 9.5), capped at ~30 KB. */
internalLessonsRouter.get('/lessons/:id/context', async (req, res) => {
  const lesson = await Lesson.findById(objectId.parse(req.params.id)).lean();
  if (!lesson) throw notFound('Lesson');
  const offering = await getOffering(lesson.offeringId);
  const [teacher, avatar, course, university, student] = await Promise.all([
    Teacher.findById(lesson.teacherId).lean(),
    TeacherAvatar.findOne({ teacherId: lesson.teacherId }).lean(),
    Course.findById(offering.courseId).lean(),
    University.findById(offering.universityId).select('name').lean(),
    User.findById(lesson.userId).select('name semester profile.language').lean(),
  ]);
  const filters = { courseId: String(offering.courseId), teacherId: String(offering.teacherId) };
  const [notes, questions, freq] = await Promise.all([
    hybridSearch(lesson.topic, { ...filters, kind: 'note' }, 5, { parse: false }).catch(() => null),
    hybridSearch(lesson.topic, { ...filters, kind: 'question' }, 5, { parse: false }).catch(() => null),
    topicFrequency(filters.courseId, filters.teacherId, 10),
  ]);
  // notes first, then past-paper questions; top 8 overall
  let ragChunks = [...(notes?.results ?? []), ...(questions?.results ?? [])]
    .slice(0, 8)
    .map((c) => ({ sourceLabel: c.sourceLabel, text: c.text.slice(0, 2500), kind: c.kind, year: c.year ?? null }));

  const ready = avatar?.status === 'ready';
  // free zero-shot voice: a 15-minute signed link to the consented sample + its transcript
  const refUrl = ready && avatar?.voiceReference && !avatar.voiceId && avatar.voiceSamplePublicId ? signedUrl(avatar.voiceSamplePublicId, 'video', 900) : null;
  const voiceReference = refUrl ? { audioUrl: refUrl, text: avatar?.voiceReferenceText ?? '' } : null;
  const build = () => ({
    lessonId: String(lesson._id),
    courseId: filters.courseId,
    teacherId: filters.teacherId,
    mode: lesson.mode,
    status: lesson.status,
    topic: lesson.topic,
    maxMinutes: lesson.maxMinutes ?? env.LESSON_MAX_MINUTES,
    teacher: { name: teacher?.name ?? 'your teacher', title: teacher?.title ?? '' },
    avatar: {
      status: avatar?.status ?? 'none',
      photoUrl: ready ? (avatar?.photoUrl ?? null) : null,
      provider: ready ? (avatar?.avatarProvider ?? null) : null,
      anamAvatarId: ready ? (avatar?.anamAvatarId ?? null) : null,
      voiceProvider: ready ? (avatar?.voiceProvider ?? (avatar?.cartesiaVoiceId ? 'cartesia' : null)) : null,
      voiceId: ready ? (avatar?.voiceId ?? avatar?.cartesiaVoiceId ?? null) : null,
      voiceReference: voiceReference,
    },
    course: { code: course?.code ?? '', title: course?.title ?? '', topics: course?.topics ?? [] },
    university: university?.name ?? '',
    student: { name: student?.name ?? 'student', semester: student?.semester ?? null, language: student?.profile?.language ?? 'en' },
    ragChunks,
    topicFrequency: freq,
  });
  let ctx = build();
  while (Buffer.byteLength(JSON.stringify(ctx)) > MAX_CONTEXT_BYTES && ragChunks.length) {
    ragChunks = ragChunks.slice(0, -1);
    ctx = build();
  }
  res.json(ctx);
});

const eventInput = z.discriminatedUnion('type', [
  z.object({ type: z.literal('started'), payload: z.object({}).loose().default({}) }),
  z.object({ type: z.literal('board'), payload: z.object({ title: z.string().max(120), points: z.array(z.string().max(200)).max(5) }) }),
  z.object({
    type: z.literal('transcript'),
    payload: z.object({ entries: z.array(z.object({ role: z.enum(['teacher', 'student']), text: z.string().max(4000), at: z.coerce.date().optional() })).max(200) }),
  }),
  z.object({
    type: z.literal('quiz'),
    payload: z.object({
      correct: z.number().int().min(0),
      total: z.number().int().min(1),
      questions: z.array(z.object({ q: z.string(), answer: z.string() })).max(5).default([]),
    }),
  }),
  z.object({
    type: z.literal('ended'),
    payload: z.object({ summary: z.string().max(3000).optional(), nextTopics: z.array(z.string().max(120)).max(5).default([]), reason: z.string().max(60).default('completed') }),
  }),
]);

internalLessonsRouter.post('/lessons/:id/events', async (req, res) => {
  const lesson = await Lesson.findById(objectId.parse(req.params.id)).lean<LessonDoc & { _id: Types.ObjectId }>();
  if (!lesson) throw notFound('Lesson');
  const ev = body(req, eventInput);
  switch (ev.type) {
    case 'started':
      if (lesson.status === 'starting') await Lesson.updateOne({ _id: lesson._id }, { status: 'live', startedAt: new Date() });
      break;
    case 'board':
      await Lesson.updateOne({ _id: lesson._id }, { $push: { board: { ...ev.payload, at: new Date() } } });
      break;
    case 'transcript':
      await Lesson.updateOne(
        { _id: lesson._id },
        { $push: { transcript: { $each: ev.payload.entries.map((e) => ({ ...e, at: e.at ?? new Date() })) } } },
      );
      break;
    case 'quiz': {
      const { correct, total, questions } = ev.payload;
      const qs = questions.length ? questions : Array.from({ length: total }, (_, i) => ({ q: `Oral question ${i + 1}`, answer: '' }));
      const attempt = await QuizAttempt.create({
        userId: lesson.userId,
        offeringId: lesson.offeringId,
        topic: lesson.topic,
        source: 'lesson',
        questions: qs.map((q, i) => ({ ...q, userAnswer: '', correct: i < correct })),
        score: Math.round((Math.min(correct, total) / total) * 100),
      });
      await Lesson.updateOne({ _id: lesson._id }, { quiz: attempt._id, quizResult: { correct, total } });
      break;
    }
    case 'ended':
      if (lesson.status === 'ended') {
        await Lesson.updateOne({ _id: lesson._id }, { summary: ev.payload.summary, nextTopics: ev.payload.nextTopics });
      } else {
        await endLesson(lesson, ev.payload.reason, { summary: ev.payload.summary, nextTopics: ev.payload.nextTopics } as never);
      }
      break;
  }
  res.json({ ok: true });
});
