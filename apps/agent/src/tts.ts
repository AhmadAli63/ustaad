import { inference, log } from '@livekit/agents';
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
 * Fallback chain (logged): the teacher's cloned Fish Audio voice → the teacher's own sample as a Fish Audio
 * reference (zero-shot, free API) → Fish Audio default voice → LiveKit Inference stock voice.
 */
export function chooseTTS(lc: LessonContext, reference: { audio: Uint8Array; text: string } | null = null) {
  const { voiceProvider, voiceId } = lc.avatar;
  const fish = (id: string, cloned: boolean) => {
    log().info(cloned ? 'TTS: Fish Audio cloned voice' : 'TTS: Fish Audio default voice');
    return new fishaudio.TTS({ apiKey: config.FISH_API_KEY, model: config.FISH_TTS_MODEL, voiceId: id });
  };
  if (voiceId && voiceProvider === 'fishaudio' && config.FISH_API_KEY) return fish(voiceId, true);
  if (reference && config.FISH_API_KEY) {
    log().info('TTS: Fish Audio zero-shot clone from the teacher\'s sample');
    return new fishaudio.TTS({ apiKey: config.FISH_API_KEY, model: config.FISH_TTS_MODEL, references: [reference] });
  }
  if (config.FISH_API_KEY && config.FISH_DEFAULT_VOICE_ID) return fish(config.FISH_DEFAULT_VOICE_ID, false);
  log().info('TTS: LiveKit Inference stock voice (no teacher voice available)');
  return new inference.TTS({ model: 'cartesia/sonic-3' });
}
