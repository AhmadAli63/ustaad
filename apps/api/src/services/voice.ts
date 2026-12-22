import { env, voiceProvider } from '../config/env.js';
import { generateText } from 'ai';
import { badRequest, notConfigured } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { llmAvailable, visionModel } from '../ai/provider.js';
import * as fish from './fishaudio.js';

/** Voice cloning on Fish Audio (null when FISH_API_KEY isn't set). */
export async function cloneTeacherVoice(opts: { clip: Buffer; filename: string; mimeType: string; name: string }) {
  const provider = voiceProvider();
  if (!provider) return null;
  return { provider, voiceId: await fish.cloneVoice(opts) };
}

export async function deleteTeacherVoice(voiceId: string | null | undefined) {
  if (voiceId) return fish.deleteVoice(voiceId);
}

export async function sampleVoice(text: string, voiceId: string | null | undefined) {
  if (!voiceProvider()) throw notConfigured('fishaudio');
  const id = voiceId ?? env.FISH_DEFAULT_VOICE_ID;
  if (!id) throw badRequest('No cloned voice yet and no FISH_DEFAULT_VOICE_ID set');
  return fish.ttsBytes(text, id);
}

/** Look up a Fish Audio voice created outside Ustaad (pasted ID). */
export async function lookupExternalVoice(voiceId: string) {
  return fish.getVoice(voiceId);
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
