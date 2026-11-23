/**
 * Deterministic weekly allocation (Section 8.2 step 1). Pure + unit-tested.
 * weight = goal factor × exam-proximity factor × weakness factor; sessions of 30–90 min on preferred days.
 */
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type DayKey = (typeof DAY_KEYS)[number];

export const GOAL_FACTOR = { pass: 1.0, good_grade: 1.3, mastery: 1.6 } as const;

export type CourseInput = {
  offeringId: string;
  goal: keyof typeof GOAL_FACTOR;
  daysToNextExam: number | null;
  avgQuizScore: number | null; // 0–100, null = no data
};

export type Slot = { offeringId: string; day: Date; dayKey: DayKey; startTime: string; minutes: number };

export function courseWeight(c: CourseInput): number {
  const goal = GOAL_FACTOR[c.goal] ?? 1;
  const exam = c.daysToNextExam === null || c.daysToNextExam < 0 ? 1 : c.daysToNextExam <= 7 ? 2 : c.daysToNextExam <= 14 ? 1.5 : 1;
  const weak = c.avgQuizScore !== null && c.avgQuizScore < 50 ? 1.3 : 1;
  return goal * exam * weak;
}

/** Monday 00:00 (local) of the week containing `d`. */
export function weekStartOf(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7; // Mon=0
  x.setDate(x.getDate() - dow);
  return x;
}

const round15 = (m: number) => Math.round(m / 15) * 15;

/** Split a course's minutes into sessions between 30 and 90 minutes (multiples of 15). */
export function splitMinutes(total: number): number[] {
  if (total < 30) return total >= 15 ? [30] : [];
  const n = Math.ceil(total / 90);
  const base = Math.max(30, round15(total / n));
  const out = Array.from({ length: n }, () => base);
  // fix rounding drift on the last session, staying within 30–90
  const drift = total - base * n;
  out[n - 1] = Math.min(90, Math.max(30, out[n - 1]! + round15(drift)));
  return out;
}

export function allocateWeek(opts: {
  weeklyHours: number;
  preferredDays: string[];
  courses: CourseInput[];
  now: Date;
  /** Plan from `now` onwards when true (mid-week regeneration); full week when false. */
  fromToday?: boolean;
  firstStart?: string; // "18:00"
}): { minutesByCourse: Record<string, number>; weights: Record<string, number>; slots: Slot[] } {
  const totalMinutes = Math.max(0, Math.round(opts.weeklyHours * 60));
  const weights = Object.fromEntries(opts.courses.map((c) => [c.offeringId, courseWeight(c)]));
  const sum = Object.values(weights).reduce((a, b) => a + b, 0) || 1;

  const start = weekStartOf(opts.now);
  const today = new Date(opts.now);
  today.setHours(0, 0, 0, 0);
  const allDays = DAY_KEYS.map((k, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return { key: k, date: d };
  });
  const remaining = allDays.filter((d) => !opts.fromToday || d.date >= today);
  let days = remaining.filter((d) => opts.preferredDays.includes(d.key));
  if (!days.length) days = remaining.length ? remaining : allDays.slice(-1);

  // when planning mid-week, scale the budget to the share of preferred days left
  const prefTotal = allDays.filter((d) => opts.preferredDays.includes(d.key)).length || 7;
  const budget = opts.fromToday ? Math.round((totalMinutes * Math.min(days.length, prefTotal)) / prefTotal) : totalMinutes;

  const minutesByCourse: Record<string, number> = {};
  for (const c of opts.courses) minutesByCourse[c.offeringId] = round15((budget * weights[c.offeringId]!) / sum);

  // biggest-weight courses first so they get the earliest, least-loaded days
  const sessions = opts.courses
    .slice()
    .sort((a, b) => weights[b.offeringId]! - weights[a.offeringId]! || a.offeringId.localeCompare(b.offeringId))
    .flatMap((c) => splitMinutes(minutesByCourse[c.offeringId]!).map((m) => ({ offeringId: c.offeringId, minutes: m })));

  // rounding to 15-minute blocks can overshoot: trim the longest sessions (never below 30) to stay within budget
  let over = sessions.reduce((a, x) => a + x.minutes, 0) - budget;
  while (over > 0) {
    const longest = sessions.filter((x) => x.minutes > 30).sort((a, b) => b.minutes - a.minutes)[0];
    if (!longest) break;
    longest.minutes -= 15;
    over -= 15;
  }

  const load = new Map(days.map((d) => [d.key, 0]));
  const coursesOnDay = new Map(days.map((d) => [d.key, new Set<string>()]));
  const placed: { offeringId: string; minutes: number; day: (typeof days)[number] }[] = [];
  for (const s of sessions) {
    const ranked = days
      .slice()
      .sort(
        (a, b) =>
          Number(coursesOnDay.get(a.key)!.has(s.offeringId)) - Number(coursesOnDay.get(b.key)!.has(s.offeringId)) ||
          load.get(a.key)! - load.get(b.key)! ||
          a.date.getTime() - b.date.getTime(),
      );
    const day = ranked[0]!;
    load.set(day.key, load.get(day.key)! + s.minutes);
    coursesOnDay.get(day.key)!.add(s.offeringId);
    placed.push({ ...s, day });
  }

  // start times: stack from firstStart with 15-minute breaks
  const [h0, m0] = (opts.firstStart ?? '18:00').split(':').map(Number) as [number, number];
  const cursor = new Map<string, number>();
  const slots: Slot[] = placed
    .sort((a, b) => a.day.date.getTime() - b.day.date.getTime())
    .map((p) => {
      const t = cursor.get(p.day.key) ?? h0 * 60 + m0;
      cursor.set(p.day.key, t + p.minutes + 15);
      const hh = String(Math.floor(t / 60) % 24).padStart(2, '0');
      const mm = String(t % 60).padStart(2, '0');
      return { offeringId: p.offeringId, day: p.day.date, dayKey: p.day.key, startTime: `${hh}:${mm}`, minutes: p.minutes };
    });
  return { minutesByCourse, weights, slots };
}
