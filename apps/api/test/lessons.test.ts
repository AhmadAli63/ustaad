import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION, consentStatement } from '@ustaad/shared';

vi.mock('../src/services/fishaudio.js', async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  cloneVoice: vi.fn(async () => 'voice_cloned_123'),
  deleteVoice: vi.fn(async () => undefined),
  ttsBytes: vi.fn(async () => Buffer.from('mp3')),
}));
vi.mock('../src/services/anam.js', () => ({ createAvatar: vi.fn(async () => 'anam_1'), deleteAvatar: vi.fn(async () => undefined) }));
vi.mock('../src/services/livekit.js', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, deleteRoom: vi.fn(async () => undefined), ensureAgentDispatched: vi.fn(async () => 'agent-present') };
});

import { reloadEnv } from '../src/config/env.js';
import { validateConsent } from '../src/lib/consent.js';
import { Lesson, QuizAttempt, TeacherAvatar } from '../src/models/index.js';
import { deleteVoice } from '../src/services/fishaudio.js';
import { sweepLessons } from '../src/services/lessons.js';
import { setSetting, SETTING_KEYS } from '../src/services/settings.js';
import { app, enroll, makeUser, makeWorld } from './helpers.js';

const INTERNAL = { 'x-internal-key': 'test-internal-key' };

describe('consent validation', () => {
  const name = 'Rana Ajmal';
  it('requires the box, the current version and the exact statement', () => {
    expect(validateConsent({ consent: false }, name, false).ok).toBe(false);
    expect(validateConsent({ consent: 'true', statementVersion: 'v0', statementText: consentStatement(name, false) }, name, false).ok).toBe(false);
    expect(validateConsent({ consent: 'true', statementVersion: CONSENT_VERSION, statementText: 'I agree' }, name, false).ok).toBe(false);
    // the on-behalf statement is not valid for the self flow
    expect(validateConsent({ consent: true, statementVersion: CONSENT_VERSION, statementText: consentStatement(name, true) }, name, false).ok).toBe(false);
    const ok = validateConsent({ consent: 'true', statementVersion: CONSENT_VERSION, statementText: consentStatement(name, true) }, name, true);
    expect(ok).toEqual({ ok: true, text: consentStatement(name, true) });
  });
});

describe('live lessons', () => {
  let w: Awaited<ReturnType<typeof makeWorld>>;
  let s: Awaited<ReturnType<typeof makeUser>>;

  beforeAll(async () => {
    Object.assign(process.env, {
      LIVEKIT_URL: 'wss://test.livekit.cloud',
      LIVEKIT_API_KEY: 'APItest',
      LIVEKIT_API_SECRET: 'secret-secret-secret-secret-secret-123',
      ANAM_API_KEY: 'anam_test',
      LESSON_DAILY_MINUTES_PER_STUDENT: '20',
      LESSON_MAX_MINUTES: '10',
    });
    reloadEnv();
    w = await makeWorld();
    s = await makeUser('student', w.uni._id, { semester: 5 });
  });
  afterAll(() => {
    for (const k of ['LIVEKIT_URL', 'LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET', 'ANAM_API_KEY']) delete process.env[k];
    reloadEnv();
  });

  it('refuses students who are not enrolled', async () => {
    const res = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'REST APIs' });
    expect(res.status).toBe(403);
  });

  it('refuses when the teacher has no ready avatar (default setting)', async () => {
    await enroll(s.user._id, w.offering._id);
    const res = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'REST APIs' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('avatar_not_ready');
  });

  it('creates an avatar lesson with a token that dispatches the agent with metadata', async () => {
    await TeacherAvatar.create({ teacherId: w.teacher._id, status: 'ready', photoUrl: 'https://res.cloudinary.com/x/photo.jpg', voiceProvider: 'fishaudio', voiceId: 'v1', avatarProvider: 'anam', anamAvatarId: 'anam_1' });
    const res = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'REST APIs', minutes: 5 });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ serverUrl: 'wss://test.livekit.cloud', mode: 'avatar', maxMinutes: 5 });
    expect(res.body.roomName).toBe(`lesson_${res.body.lessonId}`);

    const claims = jwt.verify(res.body.participantToken, 'secret-secret-secret-secret-secret-123') as jwt.JwtPayload;
    expect(claims.sub).toBe(`student_${s.user._id}`);
    expect(claims.video).toMatchObject({ roomJoin: true, room: res.body.roomName, canPublish: true, canPublishData: true });
    const dispatch = claims.roomConfig.agents[0];
    expect(dispatch.agentName).toBe('ustaad-teacher');
    expect(JSON.parse(dispatch.metadata)).toEqual({ lessonId: res.body.lessonId, topic: 'REST APIs', studentName: 'student user', semester: 5, mode: 'avatar' });
  });

  it('allows only one active lesson per student', async () => {
    const res = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'HTTP' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('lesson_active');
  });

  it('serves the agent context and records events end to end', async () => {
    const lesson = await Lesson.findOne({ userId: s.user._id, status: 'starting' }).lean();
    const id = String(lesson!._id);
    expect((await request(app).get(`/internal/lessons/${id}/context`)).status).toBe(401);

    const ctx = await request(app).get(`/internal/lessons/${id}/context`).set(INTERNAL);
    expect(ctx.status).toBe(200);
    expect(ctx.body).toMatchObject({
      topic: 'REST APIs',
      mode: 'avatar',
      maxMinutes: 5,
      teacher: { name: 'Rana Ajmal', title: 'Sir' },
      avatar: { status: 'ready', provider: 'anam', voiceProvider: 'fishaudio', voiceId: 'v1' },
      course: { title: 'Web Technologies' },
      student: { semester: 5 },
    });
    expect(Buffer.byteLength(JSON.stringify(ctx.body))).toBeLessThan(30_000);

    const post = (type: string, payload: unknown) => request(app).post(`/internal/lessons/${id}/events`).set(INTERNAL).send({ type, payload });
    expect((await post('started', {})).status).toBe(200);
    expect((await Lesson.findById(id))!.status).toBe('live');
    await post('board', { title: 'What is REST?', points: ['Resources are nouns', 'Methods are verbs'] });
    await post('transcript', { entries: [{ role: 'teacher', text: 'Assalam o Alaikum' }, { role: 'student', text: 'Sir, example please' }] });
    await post('quiz', { correct: 2, total: 3, questions: [{ q: 'GET is?', answer: 'idempotent' }] });
    expect((await post('board', { title: 'x', points: ['1', '2', '3', '4', '5', '6'] })).status).toBe(400);
    await post('ended', { summary: 'We covered REST.', nextTopics: ['HTTP status codes'] });

    const done = await s.agent.get(`/api/lessons/${id}`);
    expect(done.body.lesson).toMatchObject({ status: 'ended', summary: 'We covered REST.', nextTopics: ['HTTP status codes'], quizResult: { correct: 2, total: 3 } });
    expect(done.body.lesson.board).toHaveLength(1);
    expect(done.body.lesson.transcript).toHaveLength(2);
    expect(done.body.lesson.quiz.score).toBe(67);
    expect(await QuizAttempt.countDocuments({ userId: s.user._id, source: 'lesson' })).toBe(1);
  });

  it('enforces the daily minutes quota', async () => {
    await Lesson.create({ userId: s.user._id, teacherId: w.teacher._id, offeringId: w.offering._id, topic: 'x', roomName: `r_${Date.now()}`, mode: 'avatar', status: 'ended', minutes: 19 });
    const res = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'CSS' });
    expect(res.status).toBe(429);
    await Lesson.deleteMany({ userId: s.user._id, topic: 'x' });
  });

  it('sweeps stuck and overdue lessons', async () => {
    const old = new Date(Date.now() - 30 * 60_000);
    const a = await Lesson.create({ userId: s.user._id, teacherId: w.teacher._id, offeringId: w.offering._id, topic: 'a', roomName: `ra_${Date.now()}`, mode: 'avatar', status: 'starting' });
    await Lesson.collection.updateOne({ _id: a._id }, { $set: { createdAt: old } });
    const b = await Lesson.create({ userId: s.user._id, teacherId: w.teacher._id, offeringId: w.offering._id, topic: 'b', roomName: `rb_${Date.now()}`, mode: 'avatar', status: 'live', startedAt: old, maxMinutes: 10 });
    const r = await sweepLessons();
    expect(r).toEqual({ failed: 1, ended: 1 });
    expect((await Lesson.findById(a._id))!.status).toBe('failed');
    expect((await Lesson.findById(b._id))!.endReason).toBe('timeout');
    await Lesson.deleteMany({ _id: { $in: [a._id, b._id] } });
  });

  it('withdrawing consent deletes the voice clone and blocks new lessons; voice-only setting re-enables them', async () => {
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const res = await admin.delete(`/api/admin/teachers/${w.teacher._id}/avatar`);
    expect(res.status).toBe(200);
    expect(res.body.avatar.status).toBe('withdrawn');
    expect(res.body.avatar.photoUrl).toBeUndefined();
    expect(res.body.avatar.voiceId).toBeUndefined();
    expect(deleteVoice).toHaveBeenCalledWith('v1');

    const blocked = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'CSS' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toMatch(/withdrawn/);

    await setSetting(SETTING_KEYS.allowVoiceOnly, true);
    const voiceOnly = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'CSS' });
    expect(voiceOnly.status).toBe(201);
    expect(voiceOnly.body.mode).toBe('voice_only');
    const ctx = await request(app).get(`/internal/lessons/${voiceOnly.body.lessonId}/context`).set(INTERNAL);
    expect(ctx.body.avatar).toEqual({ status: 'withdrawn', photoUrl: null, provider: null, anamAvatarId: null, voiceProvider: null, voiceId: null, voiceReference: null });
    await s.agent.post(`/api/lessons/${voiceOnly.body.lessonId}/end`).expect(200);
    await setSetting(SETTING_KEYS.allowVoiceOnly, false);
  });

  it('rejects avatar uploads without consent', async () => {
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const res = await admin
      .post(`/api/admin/teachers/${w.teacher._id}/avatar`)
      .field('consent', 'false')
      .attach('photo', Buffer.from('x'), { filename: 'p.jpg', contentType: 'image/jpeg' })
      .attach('voiceSample', Buffer.from('x'), { filename: 'v.webm', contentType: 'audio/webm' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('consent_required');
  });
});
