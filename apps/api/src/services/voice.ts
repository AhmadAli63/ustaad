import { env, voiceProvider, type VoiceProvider } from '../config/env.js';
import { generateText } from 'ai';
import { badRequest, notConfigured } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { llmAvailable, visionModel } from '../ai/provider.js';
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

/** Verbatim transcript of a voice sample (Fish Audio reference cloning is better with it); '' if it can't be made. */
export async function transcribeSample(audio: Buffer, mimeType: string): Promise<string> {
  if (!llmAvailable()) return '';
  try {
    const { text } = await generateText({
      model: visionModel(),
      maxRetries: 1,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Transcribe this audio verbatim, in the language spoken (Roman script for Urdu). Output only the transcript.' },
            { type: 'file', data: audio, mediaType: mimeType.replace(/^video\//, 'audio/') },
          ],
        },
      ],
    });
    return text.trim().slice(0, 2000);
  } catch (err) {
    logger.warn({ err }, 'Voice sample transcription failed: using the reference without a transcript');
    return '';
  }
}

/** Free fallback when no voice can be cloned: the teacher's own sample becomes a Fish Audio reference clip. */
export const referenceVoiceAvailable = () => !!env.FISH_API_KEY;
