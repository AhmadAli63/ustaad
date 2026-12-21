import { inference, log } from '@livekit/agents';
import * as cartesia from '@livekit/agents-plugin-cartesia';
import * as elevenlabs from '@livekit/agents-plugin-elevenlabs';
import * as fishaudio from '@livekit/agents-plugin-fishaudio';
import { config } from './config.js';
import type { LessonContext } from './metadata.js';

/**
 * Prefix of scripted "user" turns (greeting, timer). Gemini rejects a tool call that doesn't follow a user turn,
 * so each scripted reply starts with a cue message; cues are kept out of the saved transcript.
 */
export const CUE = '[lesson cue]';

/** Downloads the teacher's reference clip for Fish Audio zero-shot cloning; null (logged) if it can't. */
export async function loadVoiceReference(lc: LessonContext): Promise<{ audio: Uint8Array; text: string } | null> {
  const ref = lc.avatar.voiceReference;
  if (!ref || !config.FISH_API_KEY) return null;
  try {
    const res = await fetch(ref.audioUrl, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { audio: new Uint8Array(await res.arrayBuffer()), text: ref.text };
  } catch (err) {
    log().warn({ err }, 'Could not download the voice reference clip: falling back');
    return null;
  }
}

/**
 * Fallback chain (logged): the teacher's cloned voice on its provider (ElevenLabs / Fish Audio / Cartesia)
 * → the teacher's own sample as a Fish Audio reference (zero-shot, free API)
 * → that provider's default voice → LiveKit Inference stock voice.
 */
export function chooseTTS(lc: LessonContext, reference: { audio: Uint8Array; text: string } | null = null) {
  const { voiceProvider, voiceId } = lc.avatar;
  const eleven = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: ElevenLabs cloned voice' : 'TTS: ElevenLabs default voice');
    return new elevenlabs.TTS({ apiKey: config.ELEVENLABS_API_KEY, voiceId: id, model: config.ELEVENLABS_TTS_MODEL });
  };
  const fish = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: Fish Audio cloned voice' : 'TTS: Fish Audio default voice');
    return new fishaudio.TTS({ apiKey: config.FISH_API_KEY, model: config.FISH_TTS_MODEL, voiceId: id });
  };
  const cart = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: Cartesia cloned voice' : 'TTS: Cartesia default voice');
    return new cartesia.TTS({ model: 'sonic-3', voice: id, apiKey: config.CARTESIA_API_KEY });
  };
  if (voiceId && voiceProvider === 'elevenlabs' && config.ELEVENLABS_API_KEY) return eleven(voiceId, true);
  if (voiceId && voiceProvider === 'fishaudio' && config.FISH_API_KEY) return fish(voiceId, true);
  if (voiceId && voiceProvider === 'cartesia' && config.CARTESIA_API_KEY) return cart(voiceId, true);
  if (reference && config.FISH_API_KEY) {
    log().info('TTS: Fish Audio zero-shot clone from the teacher\'s sample');
    return new fishaudio.TTS({ apiKey: config.FISH_API_KEY, model: config.FISH_TTS_MODEL, references: [reference] });
  }
  if (config.ELEVENLABS_API_KEY && config.ELEVENLABS_DEFAULT_VOICE_ID) return eleven(config.ELEVENLABS_DEFAULT_VOICE_ID, false);
  if (config.FISH_API_KEY && config.FISH_DEFAULT_VOICE_ID) return fish(config.FISH_DEFAULT_VOICE_ID, false);
  if (config.CARTESIA_API_KEY && config.CARTESIA_DEFAULT_VOICE_ID) return cart(config.CARTESIA_DEFAULT_VOICE_ID, false);
  log().info('TTS: LiveKit Inference stock voice (no cloned voice available)');
  return new inference.TTS({ model: 'cartesia/sonic-3' });
}
