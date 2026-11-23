import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CONSENT_VERSION, consentStatement } from '@ustaad/shared';

vi.mock('../src/services/elevenlabs.js', () => ({
  cloneVoice: vi.fn(async () => 'eleven_voice_1'),
  deleteVoice: vi.fn(async () => undefined),
  getVoice: vi.fn(async (id: string) => ({ id, title: 'x' })),
  ttsBytes: vi.fn(async () => Buffer.from('mp3')),
  subscription: vi.fn(async () => ({ tier: 'starter', charactersLeft: 30000, canClone: true })),
}));
vi.mock('../src/services/fishaudio.js', () => ({
  cloneVoice: vi.fn(async () => 'fish_should_not_be_used'),
  deleteVoice: vi.fn(),
  getVoice: vi.fn(),
  ttsBytes: vi.fn(),
  isCloneLimitError: () => false,
}));
vi.mock('../src/services/anam.js', () => ({ createAvatar: vi.fn(async () => 'anam-1'), deleteAvatar: vi.fn(async () => undefined) }));
vi.mock('../src/services/storage.js', async (orig) => ({
  ...((await orig()) as Record<string, unknown>),
  putFile: vi.fn(async (_b: Buffer, o: { filename: string }) => ({ url: `https://res.cloudinary.com/demo/${o.filename}`, publicId: `u/${o.filename}`, resourceType: 'image', bytes: 1 })),
  deleteFile: vi.fn(async () => undefined),
}));

import sharp from 'sharp';
import { reloadEnv, voiceProvider } from '../src/config/env.js';
import { cloneVoice, deleteVoice } from '../src/services/elevenlabs.js';
import { makeUser, makeWorld } from './helpers.js';

const KEYS = { ELEVENLABS_API_KEY: 'el_test', FISH_API_KEY: 'fish_test', ANAM_API_KEY: 'anam', CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'k', CLOUDINARY_API_SECRET: 's' };

describe('ElevenLabs voice provider', () => {
  beforeAll(() => {
    Object.assign(process.env, KEYS);
    reloadEnv();
  });
  afterAll(() => {
    for (const k of Object.keys(KEYS)) delete process.env[k];
    delete process.env.VOICE_PROVIDER;
    reloadEnv();
  });

  it('auto mode prefers ElevenLabs when its key is set; VOICE_PROVIDER can force Fish', () => {
    expect(voiceProvider()).toBe('elevenlabs');
    process.env.VOICE_PROVIDER = 'fishaudio';
    reloadEnv();
    expect(voiceProvider()).toBe('fishaudio');
    delete process.env.VOICE_PROVIDER;
    reloadEnv();
  });

  it('clones on ElevenLabs at upload and deletes the clone on withdrawal', async () => {
    const w = await makeWorld();
    const { agent: admin } = await makeUser('admin', w.uni._id);
    const photo = await sharp({ create: { width: 500, height: 500, channels: 3, background: '#666' } }).jpeg().toBuffer();
    const res = await admin
      .post(`/api/admin/teachers/${w.teacher._id}/avatar`)
      .field('consent', 'true')
      .field('statementVersion', CONSENT_VERSION)
      .field('statementText', consentStatement('Rana Ajmal', true))
      .attach('photo', photo, { filename: 'p.jpg', contentType: 'image/jpeg' })
      .attach('voiceSample', Buffer.from('webm'), { filename: 'v.webm', contentType: 'audio/webm' });
    expect(res.body.avatar).toMatchObject({ status: 'ready', voiceProvider: 'elevenlabs', voiceId: 'eleven_voice_1', anamAvatarId: 'anam-1' });
    expect(cloneVoice).toHaveBeenCalledOnce();
    await admin.delete(`/api/admin/teachers/${w.teacher._id}/avatar`).expect(200);
    expect(deleteVoice).toHaveBeenCalledWith('eleven_voice_1');
  });
});
