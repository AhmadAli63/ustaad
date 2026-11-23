import { env, voiceProvider, type VoiceProvider } from '../config/env.js';
import { badRequest, notConfigured } from '../lib/errors.js';
import * as cartesia from './cartesia.js';
import * as eleven from './elevenlabs.js';
import * as fish from './fishaudio.js';

/** Provider-neutral voice cloning (ElevenLabs, Fish Audio or Cartesia, chosen by VOICE_PROVIDER / available keys). */
export async function cloneTeacherVoice(opts: { clip: Buffer; filename: string; mimeType: string; name: string }) {
  const provider = voiceProvider();
  if (!provider) return null;
  const voiceId =
    provider === 'elevenlabs' ? await eleven.cloneVoice(opts) : provider === 'fishaudio' ? await fish.cloneVoice(opts) : await cartesia.cloneVoice(opts);
  return { provider, voiceId };
}

export async function deleteTeacherVoice(provider: VoiceProvider | string | null | undefined, voiceId: string | null | undefined) {
  if (!voiceId) return;
  if (provider === 'elevenlabs') return eleven.deleteVoice(voiceId);
  if (provider === 'fishaudio') return fish.deleteVoice(voiceId);
  return cartesia.deleteVoice(voiceId); // legacy records without a provider were Cartesia
}

export async function sampleVoice(text: string, provider: string | null | undefined, voiceId: string | null | undefined) {
  const p = (voiceId ? provider : null) ?? voiceProvider();
  if (!p) throw notConfigured('elevenlabs');
  if (p === 'elevenlabs') {
    const id = voiceId ?? env.ELEVENLABS_DEFAULT_VOICE_ID;
    if (!id) throw badRequest('No cloned voice yet and no ELEVENLABS_DEFAULT_VOICE_ID set');
    return eleven.ttsBytes(text, id);
  }
  if (p === 'fishaudio') {
    const id = voiceId ?? env.FISH_DEFAULT_VOICE_ID;
    if (!id) throw badRequest('No cloned voice yet and no FISH_DEFAULT_VOICE_ID set');
    return fish.ttsBytes(text, id);
  }
  const id = voiceId ?? env.CARTESIA_DEFAULT_VOICE_ID;
  if (!id) throw badRequest('No cloned voice yet and no CARTESIA_DEFAULT_VOICE_ID set');
  return cartesia.ttsBytes(text, id);
}

/** Look up a voice created outside Ustaad (pasted ID) on the active provider. */
export async function lookupExternalVoice(provider: VoiceProvider, voiceId: string) {
  if (provider === 'elevenlabs') return eleven.getVoice(voiceId);
  if (provider === 'fishaudio') return fish.getVoice(voiceId);
  throw badRequest('Pasting a voice ID is supported for ElevenLabs and Fish Audio');
}
