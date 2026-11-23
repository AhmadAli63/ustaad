import { generateText, Output } from 'ai';
import { Types } from 'mongoose';
import { z } from 'zod';
import { chatModel, llmAvailable } from '../ai/provider.js';
import { logger } from '../lib/logger.js';
import { allocateWeek, weekStartOf, type CourseInput } from '../lib/plan-alloc.js';
import { Course, Enrollment, Material, Offering, QuizAttempt, Resource, StudyPlan, User } from '../models/index.js';
import { notify } from '../services/notifications.js';
import { topicFrequency } from '../services/search.js';

export type PlanReason = 'onboarding' | 'profile_change' | 'rebalance' | 'manual';

const DAY = 86_400_000;

function nextExamDays(o: { midtermDate?: Date | null; finalDate?: Date | null; quizDates?: unknown }, now: Date) {
  const all = [o.midtermDate, o.finalDate, ...(Array.from((o.quizDates as Iterable<Date> | undefined) ?? []) as Date[])].filter((d): d is Date => !!d).map((d) => Math.ceil((d.getTime() - now.getTime()) / DAY));
  const future = all.filter((d) => d >= 0).sort((a, b) => a - b);
  return future[0] ?? null;
}

type Candidate = {
  offeringId: string;
  courseTitle: string;
  topics: { topic: string; count: number; weak: boolean; missed: boolean; covered: boolean }[];
  resources: { id: string; title: string; type: string; topics: string[] }[];
  materials: { id: string; title: string; topics: string[] }[];
};

const fillSchema = z.object({
  sessions: z.array(z.object({ index: z.number().int(), topic: z.string(), resourceIds: z.array(z.string()).max(2), materialIds: z.array(z.string()).max(2), reason: z.string() })),
});

/** Priority: missed topics → high-frequency not yet covered → weak → syllabus order. */
export function rankTopics(c: Candidate) {
  return c.topics
    .slice()
    .sort((a, b) => Number(b.missed) - Number(a.missed) || Number(a.covered) - Number(b.covered) || b.count - a.count || Number(b.weak) - Number(a.weak));
}

/** Builds (or rebuilds) the current week's plan for a student. */
export async function buildPlan(userId: string, reason: PlanReason, now = new Date()) {
  const user = await User.findById(userId).lean();
  if (!user) throw new Error('User not found');
  const enrollments = await Enrollment.find({ userId, active: true }).lean();
  if (!enrollments.length) return { userId, reason, sessions: 0, skipped: 'no enrollments' };
  const offerings = await Offering.find({ _id: { $in: enrollments.map((e) => e.offeringId) } }).lean();
  const weekStart = weekStartOf(now);
  const existing = await StudyPlan.findOne({ userId, weekStart }).lean();
  const fourWeeksAgo = new Date(now.getTime() - 28 * DAY);
  const pastPlans = await StudyPlan.find({ userId, weekStart: { $gte: fourWeeksAgo } }).lean();
  const pastSessions = pastPlans.flatMap((p) => p.sessions);
  const attempts = await QuizAttempt.find({ userId, createdAt: { $gte: fourWeeksAgo } }).lean();

  const courseInputs: CourseInput[] = [];
  const candidates = new Map<string, Candidate>();
  for (const o of offerings) {
    const oid = String(o._id);
    const course = await Course.findById(o.courseId).lean();
    const goal = (user.profile?.goals?.find((g) => String(g.offeringId) === oid)?.goal ?? 'pass') as CourseInput['goal'];
    const mine = attempts.filter((a) => String(a.offeringId) === oid);
    const avg = mine.length ? mine.reduce((s, a) => s + a.score, 0) / mine.length : null;
    courseInputs.push({ offeringId: oid, goal, daysToNextExam: nextExamDays(o, now), avgQuizScore: avg });

    const freq = await topicFrequency(String(o.courseId), String(o.teacherId), 30);
    const weakTopics = new Set(mine.filter((a) => a.score < 50 && a.topic).map((a) => a.topic!));
    const missed = new Set(pastSessions.filter((s) => String(s.offeringId) === oid && s.status === 'missed').map((s) => s.topic));
    const covered = new Set(pastSessions.filter((s) => String(s.offeringId) === oid && s.status === 'done').map((s) => s.topic));
    const names = [...new Set([...freq.map((f) => f.topic), ...(course?.topics ?? [])])];
    const style = user.profile?.learningStyle ?? 'mixed';
    const resources = await Resource.find({ courseId: o.courseId, placeholder: { $ne: true } }).sort({ score: -1 }).limit(30).lean();
    const materials = await Material.find({ courseId: o.courseId, teacherId: o.teacherId, status: 'approved' }).select('title topics kind').limit(30).lean();
    candidates.set(oid, {
      offeringId: oid,
      courseTitle: course?.title ?? '',
      topics: names.map((t) => ({ topic: t, count: freq.find((f) => f.topic === t)?.count ?? 0, weak: weakTopics.has(t), missed: missed.has(t), covered: covered.has(t) })),
      // learning style: video → resources first; reading/practice → materials first
      resources: (style === 'reading' || style === 'practice' ? resources.slice(0, 10) : resources).map((r) => ({ id: String(r._id), title: r.title, type: r.type, topics: r.topics })),
      materials: materials.map((m) => ({ id: String(m._id), title: m.title, topics: m.topics })),
    });
  }

  const alloc = allocateWeek({
    weeklyHours: user.profile?.weeklyHours ?? 8,
    preferredDays: user.profile?.preferredDays ?? ['mon', 'wed', 'fri'],
    courses: courseInputs,
    now,
    fromToday: true,
  });

  // keep sessions already done this week; regenerate the rest
  const keep = (existing?.sessions ?? []).filter((s) => s.status === 'done' || s.status === 'skipped');

  // heuristic content (also the fallback if the LLM fails)
  const used = new Map<string, number>();
  const heuristic = alloc.slots.map((slot, index) => {
    const c = candidates.get(slot.offeringId)!;
    const ranked = rankTopics(c);
    const n = used.get(slot.offeringId) ?? 0;
    used.set(slot.offeringId, n + 1);
    const pick = ranked[n % Math.max(1, ranked.length)];
    const topic = pick?.topic ?? 'Revision';
    const match = (ts: string[]) => ts.includes(topic);
    const why = pick?.missed ? 'Missed last time, moved forward' : pick?.weak ? 'Your quiz score here was low' : pick && pick.count > 0 ? `Asked ${pick.count}× in past papers` : 'Next syllabus topic';
    return {
      index,
      topic,
      resourceIds: c.resources.filter((r) => match(r.topics)).slice(0, 1).map((r) => r.id),
      materialIds: c.materials.filter((m) => match(m.topics)).slice(0, 1).map((m) => m.id),
      reason: why,
    };
  });
  // rebalance: add one revision slot for the weakest course if there is room
  if (reason === 'rebalance' && alloc.slots.length) {
    const weakest = courseInputs.slice().sort((a, b) => (a.avgQuizScore ?? 100) - (b.avgQuizScore ?? 100))[0]!;
    const last = alloc.slots[alloc.slots.length - 1]!;
    const [h, m] = last.startTime.split(':').map(Number) as [number, number];
    const t = h * 60 + m + last.minutes + 15;
    alloc.slots.push({ ...last, offeringId: weakest.offeringId, minutes: 30, startTime: `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` });
    heuristic.push({ index: heuristic.length, topic: 'Revision of missed topics', resourceIds: [], materialIds: [], reason: 'Added to catch up after missed sessions' });
  }

  let content = heuristic;
  if (llmAvailable() && alloc.slots.length) {
    try {
      const { output } = await generateText({
        model: chatModel(),
        output: Output.object({ schema: fillSchema }),
        system:
          'You plan a university student’s study sessions. For each slot choose ONE topic from that course’s candidate topics ' +
          '(prioritise missed topics, then frequently-examined topics not yet covered, then weak topics), attach 1–2 resource/material ids ' +
          'that match the topic and the learning style, and give a short reason (max 12 words). Use only ids from the candidates.',
        prompt: JSON.stringify({
          learningStyle: user.profile?.learningStyle ?? 'mixed',
          reason,
          slots: alloc.slots.map((s, index) => ({ index, offeringId: s.offeringId, day: s.dayKey, minutes: s.minutes })),
          candidates: [...candidates.values()].map((c) => ({ ...c, topics: rankTopics(c).slice(0, 12) })),
          suggestion: heuristic,
        }),
      });
      const valid = (ids: string[], pool: { id: string }[]) => ids.filter((id) => pool.some((p) => p.id === id));
      content = heuristic.map((h) => {
        const o = output.sessions.find((s) => s.index === h.index);
        const c = candidates.get(alloc.slots[h.index]!.offeringId)!;
        if (!o) return h;
        return { ...h, topic: o.topic || h.topic, resourceIds: valid(o.resourceIds, c.resources), materialIds: valid(o.materialIds, c.materials), reason: o.reason || h.reason };
      });
    } catch (err) {
      logger.warn({ err }, 'LLM plan fill failed; using heuristic plan');
    }
  }

  const sessions = [
    ...keep,
    ...alloc.slots.map((s, i) => ({
      offeringId: new Types.ObjectId(s.offeringId),
      topic: content[i]!.topic,
      day: s.day,
      startTime: s.startTime,
      minutes: s.minutes,
      resourceIds: content[i]!.resourceIds.map((id) => new Types.ObjectId(id)),
      materialIds: content[i]!.materialIds.map((id) => new Types.ObjectId(id)),
      reason: content[i]!.reason,
      status: 'planned' as const,
    })),
  ];
  await StudyPlan.updateOne({ userId, weekStart }, { $set: { generatedBy: 'ai', reason, sessions } }, { upsert: true });
  await notify(userId, {
    type: 'plan',
    title: reason === 'rebalance' ? 'Your study plan was rebalanced' : 'Your study plan is ready',
    body: `${sessions.length} sessions this week (${Math.round(sessions.reduce((a, s) => a + s.minutes, 0) / 6) / 10} h).`,
    link: '/plan',
  });
  return { userId, reason, sessions: sessions.length, minutesByCourse: alloc.minutesByCourse };
}

/** Marks past planned sessions as missed; replans students with ≥2 missed this week or a quiz < 50 in 3 days. */
export async function replanSweep(now = new Date()) {
  const weekStart = weekStartOf(now);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const plans = await StudyPlan.find({ weekStart }).lean();
  let marked = 0;
  const replanned: string[] = [];
  for (const p of plans) {
    let changed = false;
    const sessions = p.sessions.map((s) => {
      if (s.status === 'planned' && new Date(s.day) < today) {
        changed = true;
        marked++;
        return { ...s, status: 'missed' as const };
      }
      return s;
    });
    if (changed) await StudyPlan.updateOne({ _id: p._id }, { sessions });
    const missed = sessions.filter((s) => s.status === 'missed').length;
    const lowQuiz = await QuizAttempt.exists({ userId: p.userId, score: { $lt: 50 }, createdAt: { $gte: new Date(now.getTime() - 3 * DAY) } });
    if (missed >= 2 || lowQuiz) {
      await buildPlan(String(p.userId), 'rebalance', now);
      replanned.push(String(p.userId));
    }
  }
  return { plans: plans.length, markedMissed: marked, replanned: replanned.length };
}
