import { describe, expect, it } from 'vitest';
import { parseJobMetadata, type LessonContext } from '../src/metadata.js';
import { buildTeacherPrompt } from '../src/prompt.js';

const lc: LessonContext = {
  lessonId: '6b04201d2030b56565c0a776',
  courseId: 'c',
  teacherId: 't',
  mode: 'avatar',
  topic: 'REST APIs',
  maxMinutes: 10,
  teacher: { name: 'Rana Ajmal', title: 'Sir' },
  avatar: { status: 'ready', photoUrl: 'https://x/p.jpg', provider: 'anam', anamAvatarId: 'a1', voiceProvider: 'fishaudio', voiceId: 'v1' },
  course: { code: 'CSC336', title: 'Web Technologies', topics: ['REST APIs'] },
  university: 'Demo University',
  student: { name: 'Ahmad Ali', semester: 5, language: 'en' },
  ragChunks: [{ sourceLabel: 'Midterm 2024 · Q3', text: 'Design REST endpoints for a courses resource.', kind: 'question', year: 2024 }],
  topicFrequency: [{ topic: 'REST APIs', count: 3, years: [2024, 2025] }],
};

describe('buildTeacherPrompt', () => {
  const p = buildTeacherPrompt(lc);
  it('includes the topic, teacher, student and course', () => {
    expect(p).toContain('Teach the topic: "REST APIs" to Ahmad Ali, a semester 5 BS student, in about 10 minutes');
    expect(p).toContain('AI teaching avatar of Sir Rana Ajmal');
    expect(p).toContain('CSC336 Web Technologies');
    expect(p).toContain('You are not the real Rana Ajmal');
  });
  it('includes the teacher material with source labels and topic frequency', () => {
    expect(p).toContain('[Midterm 2024 · Q3]\nDesign REST endpoints');
    expect(p).toContain('- REST APIs: 3 question(s) (2024, 2025)');
  });
  it('has spoken-output rules and the tool flow', () => {
    for (const s of ['no markdown', 'writeOnBoard', 'giveQuiz', 'recordQuizResult', 'endLesson', "this isn't in Sir's notes"]) expect(p).toContain(s);
  });
  it('handles missing material and Roman Urdu preference', () => {
    const q = buildTeacherPrompt({ ...lc, ragChunks: [], topicFrequency: [], student: { ...lc.student, language: 'roman_ur' } });
    expect(q).toContain('No uploaded material matched');
    expect(q).toContain('prefers Roman Urdu');
  });
});

describe('parseJobMetadata', () => {
  it('parses valid dispatch metadata', () => {
    expect(parseJobMetadata(JSON.stringify({ lessonId: lc.lessonId, topic: 'REST', studentName: 'Ahmad', semester: 5, mode: 'voice_only' }))).toEqual({
      lessonId: lc.lessonId,
      topic: 'REST',
      studentName: 'Ahmad',
      semester: 5,
      mode: 'voice_only',
    });
  });
  it('applies defaults', () => {
    expect(parseJobMetadata(JSON.stringify({ lessonId: lc.lessonId, topic: 'REST' })).mode).toBe('avatar');
  });
  it('rejects bad metadata', () => {
    expect(() => parseJobMetadata('not json')).toThrow(/not valid JSON/);
    expect(() => parseJobMetadata('')).toThrow(/lessonId/);
    expect(() => parseJobMetadata(JSON.stringify({ lessonId: 'x', topic: 'a' }))).toThrow(/lessonId/);
  });
});
