import { generateText } from 'ai';
import { chatModel, llmAvailable } from '../ai/provider.js';
import { logger } from '../lib/logger.js';
import { weekStartOf } from '../lib/plan-alloc.js';
import { Course, Enrollment, Offering, QuizAttempt, StudyPlan, User } from '../models/index.js';
import { sendEmail } from '../services/email.js';
import { notify } from '../services/notifications.js';

const DAY = 86_400_000;

export async function studentReport(userId: string, now = new Date()) {
  const weekStart = weekStartOf(now);
  const plan = await StudyPlan.findOne({ userId, weekStart }).lean();
  const sessions = plan?.sessions ?? [];
  const planned = sessions.reduce((a, s) => a + s.minutes, 0);
  const studied = sessions.filter((s) => s.status === 'done').reduce((a, s) => a + s.minutes, 0);
  const enrollments = await Enrollment.find({ userId, active: true }).lean();
  const offerings = await Offering.find({ _id: { $in: enrollments.map((e) => e.offeringId) } }).lean();
  const courses = await Course.find({ _id: { $in: offerings.map((o) => o.courseId) } }).select('code title').lean();
  const title = (offeringId: unknown) => {
    const o = offerings.find((x) => String(x._id) === String(offeringId));
    return courses.find((c) => String(c._id) === String(o?.courseId))?.title ?? 'Course';
  };
  const attempts = await QuizAttempt.find({ userId, createdAt: { $gte: new Date(now.getTime() - 7 * DAY) } }).lean();
  const quizByCourse = offerings
    .map((o) => {
      const mine = attempts.filter((a) => String(a.offeringId) === String(o._id));
      return mine.length ? { course: title(o._id), avg: Math.round(mine.reduce((s, a) => s + a.score, 0) / mine.length) } : null;
    })
    .filter(Boolean) as { course: string; avg: number }[];
  const in7 = new Date(now.getTime() + 7 * DAY);
  const upcoming = offerings
    .flatMap((o) => [
      ...(o.midtermDate ? [{ label: 'Midterm', d: o.midtermDate }] : []),
      ...(o.finalDate ? [{ label: 'Final', d: o.finalDate }] : []),
      ...Array.from(o.quizDates ?? []).map((d) => ({ label: 'Quiz', d: d as unknown as Date })),
    ].map((x) => ({ ...x, course: title(o._id) })))
    .filter((x) => x.d >= now && x.d <= in7)
    .sort((a, b) => a.d.getTime() - b.d.getTime());
  const missedTopics = sessions.filter((s) => s.status === 'missed').map((s) => `${s.topic} (${title(s.offeringId)})`);
  const topTasks = [
    ...missedTopics.slice(0, 2).map((t) => `Catch up: ${t}`),
    ...upcoming.slice(0, 2).map((u) => `Prepare for ${u.course} ${u.label.toLowerCase()} on ${u.d.toDateString()}`),
    ...sessions.filter((s) => s.status === 'planned').slice(0, 3).map((s) => `${s.topic} (${title(s.offeringId)})`),
  ].slice(0, 3);
  return {
    hoursStudied: Math.round(studied / 6) / 10,
    hoursPlanned: Math.round(planned / 6) / 10,
    done: sessions.filter((s) => s.status === 'done').length,
    missed: sessions.filter((s) => s.status === 'missed').length,
    quizByCourse,
    upcoming: upcoming.map((u) => ({ course: u.course, label: u.label, date: u.d })),
    topTasks,
  };
}

async function encouragement(name: string, r: Awaited<ReturnType<typeof studentReport>>) {
  const fallback =
    `${name}, you studied ${r.hoursStudied} of ${r.hoursPlanned} planned hours this week. ` +
    (r.upcoming.length ? `You have ${r.upcoming.length} exam(s) or quiz(zes) in the next 7 days, so start early. ` : 'No exams in the next 7 days: a good time to get ahead. ') +
    'Small steady sessions add up. Shabash, keep going!';
  if (!llmAvailable()) return fallback;
  try {
    const { text } = await generateText({
      model: chatModel(),
      system: 'Write exactly 3 short, warm, specific sentences encouraging a Pakistani university student based on their weekly study stats. No lists, no emojis.',
      prompt: JSON.stringify({ name, ...r }),
    });
    return text.trim() || fallback;
  } catch (err) {
    logger.warn({ err }, 'Weekly summary LLM failed');
    return fallback;
  }
}

export async function weeklyReport(now = new Date()) {
  const students = await User.find({ role: 'student', onboarded: true, emailVerified: true }).select('name email').lean();
  let sent = 0;
  for (const s of students) {
    const r = await studentReport(String(s._id), now);
    const summary = await encouragement(s.name.split(' ')[0] ?? s.name, r);
    const lines = [
      summary,
      '',
      `Studied: ${r.hoursStudied} h of ${r.hoursPlanned} h planned · ${r.done} sessions done, ${r.missed} missed`,
      r.quizByCourse.length ? `Quiz average: ${r.quizByCourse.map((q) => `${q.course} ${q.avg}%`).join(', ')}` : 'No quizzes this week.',
      r.upcoming.length ? `Coming up: ${r.upcoming.map((u) => `${u.course} ${u.label} (${new Date(u.date).toDateString()})`).join('; ')}` : 'No exams in the next 7 days.',
      '',
      'Next week, start with:',
      ...r.topTasks.map((t, i) => `${i + 1}. ${t}`),
    ];
    await sendEmail(s.email, 'Your Ustaad weekly report', lines.join('\n'));
    await notify(s._id, { type: 'weekly_report', title: 'Your weekly report', body: `${summary}\n${lines.slice(2, 5).join('\n')}`, link: '/plan' });
    sent++;
  }
  return { students: students.length, sent };
}
