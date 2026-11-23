import { describe, expect, it } from 'vitest';
import { parseIntent, resourceScore, rrfMerge, snippet } from '../src/lib/rank.js';

describe('rrfMerge', () => {
  it('fuses ranks with 1/(60+rank)', () => {
    const res = rrfMerge([[{ id: 'a' }, { id: 'b' }, { id: 'c' }], [{ id: 'c' }, { id: 'a' }]]);
    expect(res.map((r) => r.id)).toEqual(['a', 'c', 'b']);
    expect(res[0]!.score).toBeCloseTo(1 / 61 + 1 / 62, 10);
    expect(res[1]!.ranks).toEqual([3, 1]);
    expect(res[2]!.ranks).toEqual([2, null]);
  });

  it('ignores duplicates within a list and handles empty lists', () => {
    const res = rrfMerge([[{ id: 'a' }, { id: 'a' }], []]);
    expect(res).toHaveLength(1);
    expect(res[0]!.score).toBeCloseTo(1 / 61, 10);
    expect(rrfMerge([[], []])).toEqual([]);
  });

  it('an item ranked in both lists beats a single top rank', () => {
    const res = rrfMerge([[{ id: 'x' }, { id: 'y' }], [{ id: 'z' }, { id: 'y' }]]);
    expect(res[0]!.id).toBe('y');
  });
});

describe('parseIntent', () => {
  const teachers = [
    { id: 't1', name: 'Ahmed Khan' },
    { id: 't2', name: 'Rana Ajmal' },
    { id: 't3', name: 'Teacher A' },
  ];
  const now = new Date('2026-11-23');

  it('extracts teacher + exam type from the plan example', () => {
    const r = parseIntent("deadlock questions from Sir Ahmed's finals", teachers, now);
    expect(r).toMatchObject({ query: 'deadlock', teacherId: 't1', examType: 'final', kind: 'question' });
  });

  it('extracts year and midterm', () => {
    const r = parseIntent('REST API midterm 2024', teachers, now);
    expect(r).toMatchObject({ query: 'REST API', examType: 'midterm', year: 2024 });
    expect(r.teacherId).toBeUndefined();
  });

  it('matches full names and quizzes', () => {
    const r = parseIntent('Rana Ajmal quizzes on react hooks', teachers, now);
    expect(r).toMatchObject({ teacherId: 't2', examType: 'quiz', query: 'react hooks' });
  });

  it('leaves plain semantic queries untouched', () => {
    const r = parseIntent('how does normalization remove redundancy', teachers, now);
    expect(r.query).toBe('how does normalization remove redundancy');
    expect(r.teacherId).toBeUndefined();
    expect(r.examType).toBeUndefined();
  });

  it('ignores implausible future years and generic name parts', () => {
    const r = parseIntent('teacher questions 2099', teachers, now);
    expect(r.year).toBeUndefined();
    expect(r.teacherId).toBeUndefined();
  });
});

describe('resourceScore', () => {
  it('uses Bayesian average, completion rate and clamped uplift', () => {
    const none = resourceScore({ ratingsCount: 0, ratingAvg: 0, completions: 0, starts: 0, quizUplift: 0 });
    expect(none.bayes).toBe(3.5);
    expect(none.score).toBeCloseTo(0.5 * 0.7 + 0 + 0.2 * 0.5, 4);

    const good = resourceScore({ ratingsCount: 23, ratingAvg: 4.6, completions: 71, starts: 100, quizUplift: 8 });
    expect(good.bayes).toBeCloseTo((5 * 3.5 + 23 * 4.6) / 28, 6);
    expect(good.completionRate).toBeCloseTo(0.71);
    expect(good.score).toBeCloseTo(0.5 * (good.bayes / 5) + 0.3 * 0.71 + 0.2 * (28 / 40), 3);

    expect(resourceScore({ ratingsCount: 0, ratingAvg: 0, completions: 0, starts: 0, quizUplift: 99 }).uplift).toBe(20);
    expect(resourceScore({ ratingsCount: 0, ratingAvg: 0, completions: 0, starts: 0, quizUplift: -99 }).uplift).toBe(-20);
  });
});

describe('snippet', () => {
  it('centres on the first matching term', () => {
    const s = snippet('x '.repeat(200) + 'deadlock happens here', 'deadlock');
    expect(s.snippet).toContain('deadlock');
    expect(s.snippet.startsWith('…')).toBe(true);
    expect(s.terms).toEqual(['deadlock']);
  });
});
