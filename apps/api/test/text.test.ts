import { describe, expect, it } from 'vitest';
import { chunkNotes, estimateTokens, matchTopics, sourceLabel, splitQuestionsHeuristic } from '../src/lib/text.js';

describe('chunkNotes', () => {
  it('splits by headings and keeps the heading on each chunk', () => {
    const chunks = chunkNotes('# Intro\nHello world.\n\n# Joins\nInner join returns matching rows.');
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.heading).toBe('Intro');
    expect(chunks[1]!.text).toMatch(/^Joins\nInner join/);
  });

  it('packs long sections into ~700-token chunks with overlap', () => {
    const para = 'Normalization removes redundancy from relations. '.repeat(30); // ~1500 chars
    const text = `# Normalization\n${[para, para, para, para].join('\n\n')}`;
    const chunks = chunkNotes(text, 700, 100);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(estimateTokens(c.text)).toBeLessThanOrEqual(900);
    // overlap: the start of chunk 2 repeats the end of chunk 1
    const endOfFirst = chunks[0]!.text.slice(-80);
    expect(chunks[1]!.text).toContain(endOfFirst.slice(endOfFirst.indexOf(' ') + 1, 60));
  });

  it('ignores empty sections', () => {
    expect(chunkNotes('# A\n\n# B\ntext')).toHaveLength(1);
  });
});

describe('splitQuestionsHeuristic', () => {
  it('splits numbered questions and reads marks', () => {
    const qs = splitQuestionsHeuristic('Paper\nQ1. (5 marks) Explain HTTP.\nQ2. Describe REST [6 marks]\nQ3) Define CSS.');
    expect(qs.map((q) => q.number)).toEqual(['1', '2', '3']);
    expect(qs[0]!.marks).toBe(5);
    expect(qs[1]!.marks).toBe(6);
    expect(qs[2]!.text).toBe('Define CSS.');
  });

  it('supports "Question 2" and "3." styles', () => {
    const qs = splitQuestionsHeuristic('Question 1: Explain deadlock.\nQuestion 2: Explain paging.');
    expect(qs).toHaveLength(2);
    expect(splitQuestionsHeuristic('1. foo\n2. bar').map((q) => q.text)).toEqual(['foo', 'bar']);
  });

  it('returns [] when there is no numbering', () => {
    expect(splitQuestionsHeuristic('just some notes')).toEqual([]);
  });
});

describe('matchTopics', () => {
  const syllabus = ['REST APIs', 'React hooks and state', 'Deadlocks', 'CSS layout (Flexbox and Grid)'];
  it('matches syllabus topics by keywords', () => {
    expect(matchTopics('Design REST endpoints for an API', syllabus)).toContain('REST APIs');
    expect(matchTopics('centre a card using flexbox', syllabus)).toContain('CSS layout (Flexbox and Grid)');
    expect(matchTopics('nothing related here', syllabus)).toEqual([]);
  });
});

describe('sourceLabel', () => {
  it('builds labels for questions and notes', () => {
    expect(sourceLabel({ kind: 'past_paper', examType: 'final', year: 2025, questionNumber: '4', title: 'x' })).toBe('Final 2025 · Q4');
    expect(sourceLabel({ kind: 'past_paper', examType: 'midterm', year: 2024, questionNumber: 'Q1', title: 'x' })).toBe('Midterm 2024 · Q1');
    expect(sourceLabel({ kind: 'quiz', questionNumber: 'Question 2(b)', title: 'x' })).toBe('Quiz · Q2(b)');
    expect(sourceLabel({ kind: 'notes', heading: 'Normalization', title: 'x' })).toBe('Notes · Normalization');
    expect(sourceLabel({ kind: 'notes', title: 'Notes: HTTP (Sample, synthetic)' })).toBe('Notes · Notes: HTTP');
  });
});
