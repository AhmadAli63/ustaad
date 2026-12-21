import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION, consentStatement } from '@ustaad/shared';

vi.mock('../src/services/fishaudio.js', () => ({
  cloneVoice: vi.fn(async () => 'fish_voice_1'),
  deleteVoice: vi.fn(async () => undefined),
  ttsBytes: vi.fn(async () => Buffer.from('mp3')),
  ttsBytesWithReference: vi.fn(async () => Buffer.from('mp3-ref')),
  getVoice: vi.fn(async (id: string) => ({ id, title: 'Sir Rana (web clone)' })),
  isCloneLimitError: (err: unknown) => err instanceof Error && /model creation limit/i.test(err.message),
}));
vi.mock('../src/services/anam.js', () => ({
  createAvatar: vi.fn(async () => 'anam-avatar-uuid'),
  deleteAvatar: vi.fn(async () => undefined),
}));
vi.mock('../src/services/storage.js', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    putFile: vi.fn(async (_b: Buffer, o: { visibility: string; filename: string }) => ({
      url: `https://res.cloudinary.com/demo/${o.filename}`,
      publicId: `ustaad/${o.filename}`,
      resourceType: 'image',
      bytes: 10,
    })),
    deleteFile: vi.fn(async () => undefined),
    getFileBuffer: vi.fn(async () => Buffer.from('webm-sample')),
  };
});

import sharp from 'sharp';
import { reloadEnv } from '../src/config/env.js';
import { TeacherAvatar } from '../src/models/index.js';
import { createAvatar, deleteAvatar } from '../src/services/anam.js';
import { cloneVoice, deleteVoice, ttsBytesWithReference } from '../src/services/fishaudio.js';
import { app, enroll, makeUser, makeWorld } from './helpers.js';

const KEYS = {
  FISH_API_KEY: 'fish_test',
  ANAM_API_KEY: 'anam_test',
  CLOUDINARY_CLOUD_NAME: 'demo',
  CLOUDINARY_API_KEY: 'k',
  CLOUDINARY_API_SECRET: 's',
  LIVEKIT_URL: 'wss://test.livekit.cloud',
  LIVEKIT_API_KEY: 'APItest',
  LIVEKIT_API_SECRET: 'secret-secret-secret-secret-secret-123',
};

describe('free providers: Fish Audio voice clone + Anam video avatar', () => {
  beforeAll(() => {
    Object.assign(process.env, KEYS);
    reloadEnv();
  });
  afterAll(() => {
    for (const k of Object.keys(KEYS)) delete process.env[k];
    reloadEnv();
  });

  it('upload clones the voice on Fish Audio, builds an Anam avatar, and lessons run in avatar mode', async () => {
    const w = await makeWorld();
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const photo = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#888' } }).jpeg().toBuffer();

    const res = await admin
      .post(`/api/admin/teachers/${w.teacher._id}/avatar`)
      .field('consent', 'true')
      .field('statementVersion', CONSENT_VERSION)
      .field('statementText', consentStatement('Rana Ajmal', true))
      .field('onBehalf', 'true')
      .attach('photo', photo, { filename: 'p.jpg', contentType: 'image/jpeg' })
      .attach('voiceSample', Buffer.from('webm'), { filename: 'v.webm', contentType: 'audio/webm' });
    expect(res.status).toBe(200);
    expect(res.body.avatar).toMatchObject({ status: 'ready', voiceProvider: 'fishaudio', voiceId: 'fish_voice_1', avatarProvider: 'anam', anamAvatarId: 'anam-avatar-uuid' });
    expect(cloneVoice).toHaveBeenCalledOnce();
    expect(createAvatar).toHaveBeenCalledWith(expect.any(Buffer), 'Sir Rana Ajmal');

    const info = await admin.get(`/api/admin/teachers/${w.teacher._id}/avatar`);
    expect(info.body.services).toMatchObject({ voice: 'fishaudio', video: 'anam' });

    const s = await makeUser('student', w.uni._id);
    await enroll(s.user._id, w.offering._id);
    const lesson = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'REST APIs', minutes: 3 });
    expect(lesson.status).toBe(201);
    expect(lesson.body).toMatchObject({ mode: 'avatar', maxMinutes: 3 });

    const ctx = await request(app).get(`/internal/lessons/${lesson.body.lessonId}/context`).set('x-internal-key', 'test-internal-key');
    expect(ctx.body.avatar).toMatchObject({ provider: 'anam', anamAvatarId: 'anam-avatar-uuid', voiceProvider: 'fishaudio', voiceId: 'fish_voice_1' });
    await s.agent.post(`/api/lessons/${lesson.body.lessonId}/end`).expect(200);

    const out = await admin.delete(`/api/admin/teachers/${w.teacher._id}/avatar`);
    expect(out.body.avatar.status).toBe('withdrawn');
    expect(deleteVoice).toHaveBeenCalledWith('fish_voice_1');
    expect(deleteAvatar).toHaveBeenCalledWith('anam-avatar-uuid');
    const doc = await TeacherAvatar.findOne({ teacherId: w.teacher._id }).lean();
    expect(doc!.voiceId).toBeUndefined();
    expect(doc!.anamAvatarId).toBeUndefined();
  });

  it("falls back to the sample as a Fish reference clip when the free API can't clone, and still accepts a pasted voice ID", async () => {
    vi.mocked(cloneVoice).mockRejectedValueOnce(
      new Error('Fish Audio clone failed (403): {"message":"API model creation limit reached (0/0). Top up API credit to raise the limit."}'),
    );
    const w = await makeWorld();
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const photo = await sharp({ create: { width: 500, height: 500, channels: 3, background: '#777' } }).jpeg().toBuffer();
    const up = await admin
      .post(`/api/admin/teachers/${w.teacher._id}/avatar`)
      .field('consent', 'true')
      .field('statementVersion', CONSENT_VERSION)
      .field('statementText', consentStatement('Rana Ajmal', true))
      .attach('photo', photo, { filename: 'p.jpg', contentType: 'image/jpeg' })
      .attach('voiceSample', Buffer.from('webm'), { filename: 'v.webm', contentType: 'audio/webm' });
    expect(up.body.avatar).toMatchObject({ status: 'ready', voiceProvider: 'fishaudio', voiceReference: true, anamAvatarId: 'anam-avatar-uuid' });
    expect(up.body.avatar.voiceId).toBeUndefined();
    expect(up.body.avatar.statusReason).toMatch(/copies the voice from the sample/);
    expect((await admin.get(`/api/admin/teachers/${w.teacher._id}/avatar`)).body.services.fishReference).toBe(true);

    // test voice speaks through the reference clip
    const tv = await admin.post(`/api/admin/teachers/${w.teacher._id}/avatar/test-voice`);
    expect(tv.status).toBe(200);
    expect(ttsBytesWithReference).toHaveBeenCalledWith(expect.stringContaining('Sir Rana Ajmal'), { audio: Buffer.from('webm-sample'), text: '' });

    // the agent gets a short-lived signed link to the sample
    const s = await makeUser('student', w.uni._id);
    await enroll(s.user._id, w.offering._id);
    const lesson = await s.agent.post('/api/lessons').send({ offeringId: String(w.offering._id), topic: 'REST APIs', minutes: 3 });
    const ctx = await request(app).get(`/internal/lessons/${lesson.body.lessonId}/context`).set('x-internal-key', 'test-internal-key');
    expect(ctx.body.avatar).toMatchObject({ voiceProvider: 'fishaudio', voiceId: null, voiceReference: { audioUrl: expect.stringMatching(/^https:\/\/res\.cloudinary\.com\/demo\/video\/authenticated\//), text: '' } });
    await s.agent.post(`/api/lessons/${lesson.body.lessonId}/end`).expect(200);

    // a voice cloned on fish.audio's website still replaces it
    expect((await admin.put(`/api/admin/teachers/${w.teacher._id}/avatar/voice`).send({ voiceId: 'x' })).status).toBe(400);
    const ok = await admin.put(`/api/admin/teachers/${w.teacher._id}/avatar/voice`).send({ voiceId: 'web_voice_123456' });
    expect(ok.status).toBe(200);
    expect(ok.body.avatar).toMatchObject({ status: 'ready', voiceProvider: 'fishaudio', voiceId: 'web_voice_123456', voiceExternal: true, voiceReference: false });

    // ...and the free option can be switched back on for an existing avatar
    const back = await admin.put(`/api/admin/teachers/${w.teacher._id}/avatar/voice-reference`);
    expect(back.status).toBe(200);
    expect(back.body.avatar).toMatchObject({ status: 'ready', voiceProvider: 'fishaudio', voiceReference: true });
    expect(back.body.avatar.voiceId).toBeUndefined();

    vi.mocked(deleteVoice).mockClear();
    await admin.delete(`/api/admin/teachers/${w.teacher._id}/avatar`).expect(200);
    expect(deleteVoice).not.toHaveBeenCalled(); // a pasted voice belongs to the user's Fish account
    const doc = await TeacherAvatar.findOne({ teacherId: w.teacher._id }).lean();
    expect(doc!.voiceReference).toBeUndefined();
  });

  it('marks the avatar failed with a reason when Anam rejects the photo', async () => {
    vi.mocked(createAvatar).mockRejectedValueOnce(new Error('Anam avatar creation failed (422): image_unprocessable'));
    const w = await makeWorld();
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const photo = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#000' } }).png().toBuffer();
    const res = await admin
      .post(`/api/admin/teachers/${w.teacher._id}/avatar`)
      .field('consent', 'true')
      .field('statementVersion', CONSENT_VERSION)
      .field('statementText', consentStatement('Rana Ajmal', true))
      .attach('photo', photo, { filename: 'p.png', contentType: 'image/png' })
      .attach('voiceSample', Buffer.from('webm'), { filename: 'v.webm', contentType: 'audio/webm' });
    expect(res.body.avatar.status).toBe('failed');
    expect(res.body.avatar.statusReason).toMatch(/image_unprocessable/);
  });

  it('keeps what worked: Retry redoes only the failed video avatar, and a new photo alone keeps the voice', async () => {
    vi.mocked(createAvatar).mockRejectedValueOnce(new Error('fetch failed: getaddrinfo ENOTFOUND api.anam.ai'));
    const w = await makeWorld();
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const url = `/api/admin/teachers/${w.teacher._id}/avatar`;
    const photo = await sharp({ create: { width: 400, height: 400, channels: 3, background: '#444' } }).jpeg().toBuffer();
    const first = await admin
      .post(url)
      .field('consent', 'true')
      .field('statementVersion', CONSENT_VERSION)
      .field('statementText', consentStatement('Rana Ajmal', true))
      .attach('photo', photo, { filename: 'p.jpg', contentType: 'image/jpeg' })
      .attach('voiceSample', Buffer.from('webm'), { filename: 'v.webm', contentType: 'audio/webm' });
    expect(first.body.avatar).toMatchObject({ status: 'failed', voiceProvider: 'fishaudio', voiceId: 'fish_voice_1', hasVoiceSample: true });
    expect(first.body.avatar.statusReason).toMatch(/Video avatar: fetch failed/);

    // retry with no files and no fresh consent: only the video avatar is rebuilt, from the stored photo
    vi.mocked(cloneVoice).mockClear();
    vi.mocked(createAvatar).mockClear();
    const retry = await admin.post(url);
    expect(retry.status).toBe(200);
    expect(retry.body.avatar).toMatchObject({ status: 'ready', voiceId: 'fish_voice_1', anamAvatarId: 'anam-avatar-uuid' });
    expect(cloneVoice).not.toHaveBeenCalled();
    expect(createAvatar).toHaveBeenCalledOnce();

    // a new photo on its own (with consent) keeps the voice clone
    vi.mocked(deleteVoice).mockClear();
    const newPhoto = await admin
      .post(url)
      .field('consent', 'true')
      .field('statementVersion', CONSENT_VERSION)
      .field('statementText', consentStatement('Rana Ajmal', true))
      .attach('photo', photo, { filename: 'p2.jpg', contentType: 'image/jpeg' });
    expect(newPhoto.body.avatar).toMatchObject({ status: 'ready', voiceId: 'fish_voice_1' });
    expect(cloneVoice).not.toHaveBeenCalled();
    expect(deleteVoice).not.toHaveBeenCalled();

    // a file without consent is still refused
    expect((await admin.post(url).attach('photo', photo, { filename: 'p3.jpg', contentType: 'image/jpeg' })).status).toBe(400);
  });

  it('a first upload still needs both files', async () => {
    const w = await makeWorld();
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const res = await admin.post(`/api/admin/teachers/${w.teacher._id}/avatar`);
    expect(res.status).toBe(400);
    expect(res.body.error?.code ?? res.body.code).toBe('files_required');
  });
});
