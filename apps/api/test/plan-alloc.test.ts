import { describe, expect, it } from 'vitest';
import { allocateWeek, courseWeight, splitMinutes, weekStartOf } from '../src/lib/plan-alloc.js';

const monday = new Date('2026-11-23T09:00:00'); // a Monday

describe('courseWeight', () => {
  it('multiplies goal, exam proximity and weakness factors', () => {
    expect(courseWeight({ offeringId: 'a', goal: 'pass', daysToNextExam: null, avgQuizScore: null })).toBe(1);
    expect(courseWeight({ offeringId: 'a', goal: 'mastery', daysToNextExam: 30, avgQuizScore: 80 })).toBe(1.6);
    expect(courseWeight({ offeringId: 'a', goal: 'good_grade', daysToNextExam: 10, avgQuizScore: null })).toBeCloseTo(1.95);
    expect(courseWeight({ offeringId: 'a', goal: 'pass', daysToNextExam: 5, avgQuizScore: 40 })).toBeCloseTo(2.6);
    expect(courseWeight({ offeringId: 'a', goal: 'pass', daysToNextExam: -3, avgQuizScore: 50 })).toBe(1);
  });
});

describe('splitMinutes', () => {
  it('keeps sessions between 30 and 90 minutes', () => {
    for (const total of [30, 45, 60, 90, 120, 135, 200, 300]) {
      const parts = splitMinutes(total);
      expect(parts.every((p) => p >= 30 && p <= 90 && p % 15 === 0)).toBe(true);
      expect(Math.abs(parts.reduce((a, b) => a + b, 0) - total)).toBeLessThanOrEqual(15);
    }
    expect(splitMinutes(10)).toEqual([]);
    expect(splitMinutes(20)).toEqual([30]);
  });
});

describe('allocateWeek', () => {
  const courses = [
    { offeringId: 'web', goal: 'good_grade' as const, daysToNextExam: 6, avgQuizScore: 45 },
    { offeringId: 'os', goal: 'pass' as const, daysToNextExam: 26, avgQuizScore: 70 },
    { offeringId: 'db', goal: 'pass' as const, daysToNextExam: null, avgQuizScore: null },
  ];

  it('respects weekly hours and preferred days', () => {
    const r = allocateWeek({ weeklyHours: 10, preferredDays: ['mon', 'wed', 'sat'], courses, now: monday });
    const total = r.slots.reduce((a, s) => a + s.minutes, 0);
    expect(total).toBeGreaterThanOrEqual(600 - 60);
    expect(total).toBeLessThanOrEqual(600);
    expect(new Set(r.slots.map((s) => s.dayKey))).toEqual(new Set(['mon', 'wed', 'sat']));
    expect(r.slots.every((s) => s.minutes >= 30 && s.minutes <= 90)).toBe(true);
  });

  it('gives the weighted course (exam in 6 days + weak) the most time', () => {
    const r = allocateWeek({ weeklyHours: 10, preferredDays: ['mon', 'wed', 'sat'], courses, now: monday });
    expect(r.minutesByCourse.web).toBeGreaterThan(r.minutesByCourse.os!);
    expect(r.minutesByCourse.os).toBe(r.minutesByCourse.db);
  });

  it('balances load across days and avoids repeating a course on one day when possible', () => {
    const r = allocateWeek({ weeklyHours: 6, preferredDays: ['mon', 'tue', 'wed', 'thu', 'fri'], courses, now: monday });
    const perDay = new Map<string, string[]>();
    for (const s of r.slots) perDay.set(s.dayKey, [...(perDay.get(s.dayKey) ?? []), s.offeringId]);
    for (const list of perDay.values()) expect(new Set(list).size).toBe(list.length);
    const loads = [...perDay.keys()].map((k) => r.slots.filter((s) => s.dayKey === k).reduce((a, s) => a + s.minutes, 0));
    expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(90);
  });

  it('stacks start times on the same day with breaks', () => {
    const r = allocateWeek({ weeklyHours: 4, preferredDays: ['sun'], courses, now: monday, firstStart: '17:00' });
    const sun = r.slots.filter((s) => s.dayKey === 'sun');
    expect(sun[0]!.startTime).toBe('17:00');
    expect(sun[1]!.startTime).toBe(`${String(17 + Math.floor((sun[0]!.minutes + 15) / 60)).padStart(2, '0')}:${String((sun[0]!.minutes + 15) % 60).padStart(2, '0')}`);
  });

  it('mid-week regeneration only uses remaining days and scales the budget', () => {
    const thursday = new Date('2026-11-26T10:00:00');
    const r = allocateWeek({ weeklyHours: 10, preferredDays: ['mon', 'wed', 'sat'], courses, now: thursday, fromToday: true });
    expect(new Set(r.slots.map((s) => s.dayKey))).toEqual(new Set(['sat']));
    const total = r.slots.reduce((a, s) => a + s.minutes, 0);
    expect(total).toBeLessThanOrEqual(Math.round(600 / 3) + 60);
    expect(weekStartOf(thursday).getDay()).toBe(1);
  });

  it('falls back to any remaining day when no preferred day is left', () => {
    const sunday = new Date('2026-11-29T08:00:00');
    const r = allocateWeek({ weeklyHours: 5, preferredDays: ['mon'], courses, now: sunday, fromToday: true });
    expect(r.slots.every((s) => s.dayKey === 'sun')).toBe(true);
  });
});
