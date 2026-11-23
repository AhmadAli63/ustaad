import { simulateReadableStream } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setAiOverrides } from '../src/ai/provider.js';
import { tutorSystemPrompt } from '../src/ai/prompts/tutor.js';
import { reloadEnv } from '../src/config/env.js';
import { searchCapabilities } from '../src/db/indexes.js';
import { ChatMessage, Material, QuizAttempt } from '../src/models/index.js';
import { approveMaterial } from '../src/routes/moderation.js';
import { ingestMaterial } from '../src/workflows/ingest.js';
import { clearFakes, fakeEmbedding } from './fake-ai.js';
import { enroll, makeUser, makeWorld } from './helpers.js';

const usage = { inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
const finish = (unified: 'stop' | 'tool-calls') => ({ type: 'finish' as const, finishReason: { unified, raw: unified }, usage });

/** Step 1: call searchMaterial. Step 2: answer citing the label the tool returned. */
function scriptedTutor() {
  return new MockLanguageModelV4({
    doStream: [
      {
        stream: simulateReadableStream({
          chunks: [
            { type: 'stream-start', warnings: [] },
            { type: 'tool-call', toolCallId: 'c1', toolName: 'searchMaterial', input: JSON.stringify({ query: 'HTTP request response' }) },
            finish('tool-calls'),
          ],
        }),
      },
      {
        stream: simulateReadableStream({
          chunks: [
            { type: 'stream-start', warnings: [] },
            { type: 'text-start', id: 't1' },
            { type: 'text-delta', id: 't1', delta: 'HTTP is a request/response protocol ' },
            { type: 'text-delta', id: 't1', delta: '[Midterm 2024 · Q1]. Which part carries the status code?' },
            { type: 'text-end', id: 't1' },
            finish('stop'),
          ],
        }),
      },
    ],
  });
}

describe('AI tutor', () => {
  let w: Awaited<ReturnType<typeof makeWorld>>;
  let s: Awaited<ReturnType<typeof makeUser>>;

  beforeAll(async () => {
    searchCapabilities.atlasSearch = false;
    setAiOverrides({ embedding: fakeEmbedding });
    w = await makeWorld();
    s = await makeUser('student', w.uni._id);
    await enroll(s.user._id, w.offering._id);
    const m = await Material.create({
      universityId: w.uni._id, courseId: w.course._id, teacherId: w.teacher._id, uploadedBy: s.user._id,
      kind: 'past_paper', examType: 'midterm', year: 2024, title: 'Midterm 2024', mimeType: 'text/markdown', status: 'uploaded',
      inlineText: 'Q1. (5 marks) Describe the HTTP request and response cycle.\nQ2. (5 marks) Explain REST endpoints.',
    } as Record<string, unknown>);
    await ingestMaterial(String(m._id));
    await approveMaterial(String(m._id), false);
  });
  afterAll(() => clearFakes());

  it('returns 503 not_configured when no LLM is set', async () => {
    const t = await s.agent.post('/api/tutor/threads').send({ offeringId: String(w.offering._id), mode: 'explain' });
    const res = await s.agent
      .post(`/api/tutor/threads/${t.body.thread._id}/chat`)
      .send({ message: { role: 'user', parts: [{ type: 'text', text: 'hi' }] } });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('not_configured');
  });

  it('streams a grounded answer with citations and persists both messages', async () => {
    setAiOverrides({ embedding: fakeEmbedding, chat: scriptedTutor() });
    const t = await s.agent.post('/api/tutor/threads').send({ offeringId: String(w.offering._id), mode: 'explain' });
    const id = t.body.thread._id;
    const res = await s.agent
      .post(`/api/tutor/threads/${id}/chat`)
      .send({ message: { role: 'user', parts: [{ type: 'text', text: 'explain HTTP' }] } })
      .buffer(true)
      .parse((r, cb) => {
        let data = '';
        r.on('data', (c: Buffer) => (data += c.toString()));
        r.on('end', () => cb(null, data));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/event-stream/);
    const stream = res.body as string;
    expect(stream).toContain('tool-input-available');
    expect(stream).toContain('[Midterm 2024 · Q1]');
    expect(stream).toMatch(/"citations":\[\{"chunkId"/);

    await new Promise((r) => setTimeout(r, 200)); // onEnd persistence
    const msgs = await s.agent.get(`/api/tutor/threads/${id}/messages`);
    expect(msgs.body.messages).toHaveLength(2);
    expect(msgs.body.thread.title).toBe('explain HTTP');
    const reply = msgs.body.messages[1];
    expect(reply.role).toBe('assistant');
    expect(reply.metadata.citations).toEqual([expect.objectContaining({ sourceLabel: 'Midterm 2024 · Q1' })]);
  });

  it('enforces the daily message limit with a friendly message', async () => {
    process.env.TUTOR_DAILY_MESSAGES = '1';
    reloadEnv();
    try {
      setAiOverrides({ embedding: fakeEmbedding, chat: scriptedTutor() });
      const t = await s.agent.post('/api/tutor/threads').send({ offeringId: String(w.offering._id), mode: 'solve' });
      const res = await s.agent
        .post(`/api/tutor/threads/${t.body.thread._id}/chat`)
        .send({ message: { role: 'user', parts: [{ type: 'text', text: 'again' }] } });
      expect(res.status).toBe(429);
      expect(res.body.error.message).toMatch(/tutor messages for today/);
      expect(await ChatMessage.countDocuments({ userId: s.user._id, role: 'user' })).toBe(1);
    } finally {
      delete process.env.TUTOR_DAILY_MESSAGES;
      reloadEnv();
    }
  });

  it('keeps threads private to their owner', async () => {
    const other = await makeUser('student', w.uni._id);
    const t = await s.agent.post('/api/tutor/threads').send({ offeringId: String(w.offering._id), mode: 'quiz' });
    expect((await other.agent.get(`/api/tutor/threads/${t.body.thread._id}/messages`)).status).toBe(404);
  });

  it('saves a quiz attempt with a computed score', async () => {
    const res = await s.agent.post('/api/quiz/attempts').send({
      offeringId: String(w.offering._id),
      topic: 'HTTP',
      source: 'tutor',
      questions: [
        { q: 'a', answer: 'x', userAnswer: 'x', correct: true },
        { q: 'b', answer: 'y', userAnswer: 'z', correct: false },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.attempt.score).toBe(50);
    expect(await QuizAttempt.countDocuments({ userId: s.user._id })).toBe(1);
  });

  it('builds mode prompts that ground answers and handle Roman Urdu', () => {
    const p = tutorSystemPrompt(
      { course: { code: 'CSC336', title: 'Web Technologies' }, teacher: { title: 'Sir', name: 'Rana Ajmal' }, university: 'Demo U', language: 'roman_ur', studentName: 'Ahmad' },
      'exam_prep',
    );
    expect(p).toContain('CSC336 Web Technologies, taught by Sir Rana Ajmal at Demo U');
    expect(p).toContain('getTopicFrequency');
    expect(p).toContain('Roman Urdu');
    expect(p).toContain("'General knowledge'");
  });
});
