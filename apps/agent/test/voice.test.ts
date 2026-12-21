import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/config.js', async (orig) => {
  const real = (await orig()) as { config: Record<string, unknown> };
  return { ...real, config: { ...real.config, FISH_API_KEY: 'fish_test', ELEVENLABS_API_KEY: undefined, ELEVENLABS_DEFAULT_VOICE_ID: undefined, CARTESIA_API_KEY: undefined } };
});

import { initializeLogger } from '@livekit/agents';
import * as fishaudio from '@livekit/agents-plugin-fishaudio';
import { CUE, chooseTTS, loadVoiceReference } from '../src/tts.js';
import type { LessonContext } from '../src/metadata.js';

const base = {
  avatar: { status: 'ready', photoUrl: null, provider: 'anam', anamAvatarId: 'a1', voiceProvider: 'fishaudio', voiceId: null, voiceReference: { audioUrl: 'https://res.cloudinary.com/x/sample.webm', text: 'hello' } },
} as unknown as LessonContext;

initializeLogger({ pretty: false, level: 'silent' });
afterEach(() => vi.unstubAllGlobals());

describe('free voice copy (Fish Audio reference clip)', () => {
  it('downloads the sample and speaks through Fish with it as a reference', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]))));
    const ref = await loadVoiceReference(base);
    expect(ref).toEqual({ audio: new Uint8Array([1, 2, 3]), text: 'hello' });
    expect(chooseTTS(base, ref)).toBeInstanceOf(fishaudio.TTS);
  });

  it('falls back (no reference) when the sample cannot be downloaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('no', { status: 403 })));
    expect(await loadVoiceReference(base)).toBeNull();
  });

  it('marks scripted turns so they stay out of the transcript', () => {
    expect(CUE).toMatch(/^\[.+\]$/);
  });
});
