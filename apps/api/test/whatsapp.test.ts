import { MockLanguageModelV4 } from 'ai/test';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setAiOverrides } from '../src/ai/provider.js';
import { reloadEnv } from '../src/config/env.js';
import { searchCapabilities } from '../src/db/indexes.js';
import { ChatMessage, ChatThread, Course, Material, Offering, WhatsappContact } from '../src/models/index.js';
import { approveMaterial } from '../src/routes/moderation.js';
import { contactKey, maskPhone, toWhatsApp } from '../src/services/whatsapp.js';
import { ingestMaterial } from '../src/workflows/ingest.js';
import { clearFakes, fakeEmbedding } from './fake-ai.js';
import { app, enroll, makeUser, makeWorld } from './helpers.js';

const usage = { inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };

/** Step 1 calls searchMaterial; step 2 answers in Markdown citing the label the tool returned. */
function scriptedTutor() {
  let step = 0;
  return new MockLanguageModelV4({
    doGenerate: async () => {
      step += 1;
      if (step % 2 === 1) {
        return {
          content: [{ type: 'tool-call', toolCallId: `c${step}`, toolName: 'searchMaterial', input: JSON.stringify({ query: 'HTTP request response' }) }],
          finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
          usage,
          warnings: [],
        };
      }
      return {
        content: [{ type: 'text', text: '## HTTP\n**HTTP** is a request/response protocol [Midterm 2024 · Q1].\n- request\n- response' }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        warnings: [],
      };
    },
  });
}

const inbound = (body: Record<string, unknown>) =>
  request(app).post('/internal/whatsapp/inbound').set('x-internal-key', 'test-internal-key').send(body);

describe('WhatsApp helpers', () => {
  it('derives a sender key from the phone or the Chatwoot identifier', () => {
    expect(contactKey({ phone: '+92 300 1234567' })).toBe('923001234567');
    expect(contactKey({ phone: '', identifier: '923001234567@c.us' })).toBe('923001234567');
    expect(contactKey({ identifier: '12345678901234@lid' })).toBe('12345678901234@lid');
    expect(contactKey({})).toBeNull();
  });

  it('converts Markdown to WhatsApp formatting and masks numbers', () => {
    expect(toWhatsApp('## Title\n**bold** and [docs](https://x.dev)\n- one\n\n\n\nend')).toBe('*Title*\n*bold* and docs (https://x.dev)\n• one\n\nend');
    expect(toWhatsApp('see [Midterm 2024 · Q1]')).toBe('see [Midterm 2024 · Q1]');
    expect(toWhatsApp('x'.repeat(5000)).length).toBeLessThanOrEqual(3500);
    expect(maskPhone('923001234567')).toBe('+92 300 ***4567');
  });
});

describe('WhatsApp tutor', () => {
  let w: Awaited<ReturnType<typeof makeWorld>>;
  let s: Awaited<ReturnType<typeof makeUser>>;
  const phone = '+92 300 1112233';

  beforeAll(async () => {
    searchCapabilities.atlasSearch = false;
    setAiOverrides({ embedding: fakeEmbedding });
    w = await makeWorld();
    s = await makeUser('student', w.uni._id, { name: 'Ayesha Khan' });
    await enroll(s.user._id, w.offering._id);
    const m = await Material.create({
      universityId: w.uni._id, courseId: w.course._id, teacherId: w.teacher._id, uploadedBy: s.user._id,
      kind: 'past_paper', examType: 'midterm', year: 2024, title: 'Midterm 2024', mimeType: 'text/markdown', status: 'uploaded',
      inlineText: 'Q1. (5 marks) Describe the HTTP request and response cycle.\nQ2. (5 marks) Explain REST endpoints.',
    } as Record<string, unknown>);
    await ingestMaterial(String(m._id));
    await approveMaterial(String(m._id), false);
  });
  afterAll(() => {
    clearFakes();
    delete process.env.WHATSAPP_BOT_NUMBER;
    reloadEnv();
  });

  it('guards the internal endpoint with the internal key', async () => {
    await request(app).post('/internal/whatsapp/inbound').send({ phone, text: 'hi' }).expect(401);
  });

  it('asks unknown numbers to link their account', async () => {
    const res = await inbound({ phone: '+92 311 0000000', text: 'hello', conversationId: 7 }).expect(200);
    expect(res.body).toMatchObject({ linked: false, handoff: false });
    expect(res.body.reply).toContain('Connect WhatsApp');
  });

  it('is "not configured" until WHATSAPP_BOT_NUMBER is set', async () => {
    const st = await s.agent.get('/api/whatsapp').expect(200);
    expect(st.body).toMatchObject({ enabled: false, linked: false });
    const res = await s.agent.post('/api/whatsapp/link-code').expect(503);
    expect(res.body.error.code).toBe('not_configured');
  });

  it('links a number with the one-time code and picks the only course', async () => {
    process.env.WHATSAPP_BOT_NUMBER = '+92 300 9998877';
    reloadEnv();
    const code = await s.agent.post('/api/whatsapp/link-code').expect(201);
    expect(code.body.code).toMatch(/^\d{6}$/);
    expect(code.body.chatLink).toBe(`https://wa.me/923009998877?text=LINK%20${code.body.code}`);

    const res = await inbound({ phone, name: 'Ayesha', text: `link ${code.body.code}`, conversationId: 11 }).expect(200);
    expect(res.body.linked).toBe(true);
    expect(res.body.reply).toContain('Welcome, Ayesha');
    expect(res.body.reply).toContain('Web Technologies');

    const st = await s.agent.get('/api/whatsapp').expect(200);
    expect(st.body).toMatchObject({ enabled: true, linked: true, phone: '+92 300 ***2233', botNumber: '+923009998877' });

    // the code is single-use
    const again = await inbound({ phone: '+92 333 4445566', text: code.body.code }).expect(200);
    expect(again.body.linked).toBe(false);
  });

  it('locks a number after 5 wrong codes', async () => {
    const attacker = '+92 345 0001112';
    for (let i = 0; i < 5; i++) await inbound({ phone: attacker, text: `LINK 00000${i}` });
    const res = await inbound({ phone: attacker, text: 'LINK 123456' }).expect(200);
    expect(res.body.reply).toContain('Too many wrong codes');
  });

  it('hands off to a human when the LLM is not configured', async () => {
    const res = await inbound({ phone, text: 'What is HTTP?' }).expect(200);
    expect(res.body).toMatchObject({ handoff: true, linked: true });
  });

  it('answers a question from the teacher material in WhatsApp format and saves the chat', async () => {
    setAiOverrides({ embedding: fakeEmbedding, chat: scriptedTutor() });
    const res = await inbound({ phone, text: 'What is HTTP?', conversationId: 11 }).expect(200);
    expect(res.body.handoff).toBe(false);
    expect(res.body.reply).toBe('*HTTP*\n*HTTP* is a request/response protocol [Midterm 2024 · Q1].\n• request\n• response');

    const thread = await ChatThread.findOne({ userId: s.user._id, channel: 'whatsapp' }).lean();
    expect(thread?.mode).toBe('explain');
    const msgs = await ChatMessage.find({ threadId: thread!._id }).sort({ createdAt: 1 }).lean();
    expect(msgs.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(msgs[1]!.citations.map((c) => c.sourceLabel)).toContain('Midterm 2024 · Q1');

    // the same thread is reused for the next question
    await inbound({ phone, text: 'And HTTPS?' }).expect(200);
    expect(await ChatThread.countDocuments({ userId: s.user._id, channel: 'whatsapp' })).toBe(1);
  });

  it('supports courses, course switching, modes, new chat and human handoff', async () => {
    const course2 = await Course.create({ universityId: w.uni._id, departmentId: w.dept._id, code: 'CSC999', title: 'Operating Systems', topics: [] });
    const off2 = await Offering.create({
      universityId: w.uni._id, courseId: course2._id, teacherId: w.teacher._id, degreeId: w.degree._id, semester: 5, semesterLabel: 'Fall 2026', section: 'A',
    });
    await enroll(s.user._id, off2._id);

    const list = await inbound({ phone, text: 'courses' }).expect(200);
    expect(list.body.reply).toMatch(/1\. .*Web Technologies.*✅/);
    expect(list.body.reply).toContain('2. CSC999 Operating Systems (Sir Rana Ajmal)');

    const pick = await inbound({ phone, text: 'Course 2' }).expect(200);
    expect(pick.body.reply).toContain('Operating Systems');
    expect(String((await WhatsappContact.findOne({ key: '923001112233' }))!.offeringId)).toBe(String(off2._id));

    // a question asked before choosing a course is answered right after the pick
    await WhatsappContact.updateOne({ key: '923001112233' }, { $unset: { offeringId: 1, threadId: 1 } });
    const ask = await inbound({ phone, text: 'What is HTTP?' }).expect(200);
    expect(ask.body.reply).toContain('Which course is this about?');
    const answered = await inbound({ phone, text: 'course 1' }).expect(200);
    expect(answered.body.reply).toContain('Now helping you with');
    expect(answered.body.reply).toContain('request/response protocol');
    expect((await WhatsappContact.findOne({ key: '923001112233' }))!.pendingQuestion).toBeUndefined();

    expect((await inbound({ phone, text: 'mode exam' })).body.reply).toContain('Exam prep');
    expect((await inbound({ phone, text: 'mode dance' })).body.reply).toContain('Modes:');
    expect((await inbound({ phone, text: 'new' })).body.reply).toContain('Fresh chat');
    expect((await inbound({ phone, text: 'help' })).body.reply).toContain('*courses*');

    const human = await inbound({ phone, text: 'human' }).expect(200);
    expect(human.body.handoff).toBe(true);
  });

  it('unlinks from WhatsApp and from the website', async () => {
    const res = await inbound({ phone, text: 'unlink' }).expect(200);
    expect(res.body.linked).toBe(false);
    expect((await s.agent.get('/api/whatsapp')).body.linked).toBe(false);
    expect((await inbound({ phone, text: 'hi' })).body.reply).toContain('Connect WhatsApp');

    const code = await s.agent.post('/api/whatsapp/link-code').expect(201);
    await inbound({ phone, text: code.body.code }).expect(200);
    expect((await s.agent.get('/api/whatsapp')).body.linked).toBe(true);
    await s.agent.delete('/api/whatsapp').expect(200);
    expect((await s.agent.get('/api/whatsapp')).body.linked).toBe(false);
  });
});
