import { Types } from 'mongoose';
import type { LessonMode } from '@ustaad/shared';
import { avatarProvider, env } from '../config/env.js';
import { conflict, tooMany } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { Lesson, TeacherAvatar, type LessonDoc } from '../models/index.js';
import { deleteRoom } from './livekit.js';
import { allowVoiceOnlyWithoutAvatar } from './settings.js';

export const STARTING_TIMEOUT_MS = 2 * 60_000;

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Minutes a lesson has used (ended: stored minutes; active: elapsed so far). */
export function usedMinutes(l: Pick<LessonDoc, 'minutes' | 'startedAt' | 'endedAt' | 'createdAt' | 'status'> & { createdAt?: Date }) {
  if (typeof l.minutes === 'number') return l.minutes;
  const start = l.startedAt ?? l.createdAt;
  if (!start) return 0;
  const end = l.endedAt ?? new Date();
  return Math.max(0, (end.getTime() - new Date(start).getTime()) / 60_000);
}

export async function minutesUsedToday(userId: Types.ObjectId | string) {
  const lessons = await Lesson.find({ userId, createdAt: { $gte: startOfToday() }, status: { $ne: 'failed' } }).lean();
  return lessons.reduce((s, l) => s + usedMinutes(l as never), 0);
}

/** Decides avatar vs voice-only, or refuses. Pure policy + avatar lookup. */
export async function decideLessonMode(teacherId: Types.ObjectId | string): Promise<LessonMode> {
  const avatar = await TeacherAvatar.findOne({ teacherId }).lean();
  if (avatar?.status === 'ready') {
    const video = avatarProvider();
    if (video === 'anam' && avatar.anamAvatarId) return 'avatar';
    if (video === 'lemonslice' && avatar.photoUrl) return 'avatar';
    return 'voice_only';
  }
  if (await allowVoiceOnlyWithoutAvatar()) return 'voice_only';
  const why =
    avatar?.status === 'withdrawn'
      ? 'This teacher has withdrawn permission for AI lessons.'
      : avatar?.status === 'processing'
        ? "This teacher's AI avatar is still being prepared."
        : "This teacher's AI avatar hasn't been set up yet.";
  throw conflict(why, 'avatar_not_ready');
}

export async function assertLessonQuota(userId: Types.ObjectId, requestedMinutes: number) {
  const active = await Lesson.findOne({ userId, status: { $in: ['starting', 'live'] } }).lean();
  if (active) throw conflict('You already have a lesson in progress. End it before starting another.', 'lesson_active');
  const used = await minutesUsedToday(userId);
  const left = env.LESSON_DAILY_MINUTES_PER_STUDENT - used;
  if (left < Math.min(requestedMinutes, 2)) {
    throw tooMany(`You've used your ${env.LESSON_DAILY_MINUTES_PER_STUDENT} lesson minutes for today. Try the tutor chat, or come back tomorrow!`);
  }
  return Math.max(1, Math.min(requestedMinutes, Math.floor(left)));
}

export async function endLesson(lesson: LessonDoc & { _id: Types.ObjectId }, reason: string, extra: Partial<LessonDoc> = {}) {
  if (lesson.status === 'ended' || lesson.status === 'failed') return;
  const endedAt = new Date();
  const minutes = Math.round(usedMinutes({ ...lesson, endedAt, minutes: undefined } as never) * 10) / 10;
  await Lesson.updateOne({ _id: lesson._id }, { status: 'ended', endedAt, minutes, endReason: reason, ...extra });
  void deleteRoom(lesson.roomName);
}

/** Safety job: stuck "starting" → failed after 2 min; "live" beyond max+2 min → ended. */
export async function sweepLessons(now = new Date()) {
  const stuck = await Lesson.updateMany(
    { status: 'starting', createdAt: { $lt: new Date(now.getTime() - STARTING_TIMEOUT_MS) } },
    { status: 'failed', endReason: 'agent_did_not_join', endedAt: now, minutes: 0 },
  );
  const overdue = await Lesson.find({ status: 'live' }).lean<(LessonDoc & { _id: Types.ObjectId })[]>();
  let ended = 0;
  for (const l of overdue) {
    const limit = ((l.maxMinutes ?? env.LESSON_MAX_MINUTES) + 2) * 60_000;
    if (now.getTime() - new Date(l.startedAt ?? l.createdAt!).getTime() > limit) {
      await endLesson(l, 'timeout');
      ended++;
    }
  }
  if (stuck.modifiedCount || ended) logger.info({ failed: stuck.modifiedCount, ended }, 'Lesson sweep');
  return { failed: stuck.modifiedCount, ended };
}
