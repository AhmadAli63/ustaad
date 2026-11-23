import { env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';

/** ElevenLabs REST client: instant voice clone, delete, lookup, TTS bytes, and account check. */
const BASE = 'https://api.elevenlabs.io/v1';

function auth() {
  if (!env.ELEVENLABS_API_KEY) throw notConfigured('elevenlabs');
  return { 'xi-api-key': env.ELEVENLABS_API_KEY };
}

async function check(res: Response, what: string) {
  if (!res.ok) throw new Error(`ElevenLabs ${what} failed (${res.status}): ${(await res.text().catch(() => '')).slice(0, 300)}`);
  return res;
}

export async function cloneVoice(opts: { clip: Buffer; filename: string; mimeType: string; name: string }) {
  const form = new FormData();
  form.set('name', opts.name);
  form.set('description', 'Ustaad AI Teacher voice (consented)');
  form.set('remove_background_noise', 'true');
  form.append('files', new Blob([new Uint8Array(opts.clip)], { type: opts.mimeType }), opts.filename);
  const res = await check(await fetch(`${BASE}/voices/add`, { method: 'POST', headers: auth(), body: form }), 'clone');
  const json = (await res.json()) as { voice_id?: string };
  if (!json.voice_id) throw new Error('ElevenLabs clone returned no voice_id');
  return json.voice_id;
}

export async function deleteVoice(id: string) {
  const res = await fetch(`${BASE}/voices/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth() });
  if (res.status === 404 || res.status === 400) return; // already gone / not ours
  await check(res, 'delete voice');
}

export async function getVoice(id: string): Promise<{ id: string; title: string }> {
  const res = await fetch(`${BASE}/voices/${encodeURIComponent(id)}`, { headers: auth() });
  if (res.status === 404 || res.status === 400) throw new Error('No ElevenLabs voice with that ID in your account.');
  await check(res, 'voice lookup');
  const json = (await res.json()) as { voice_id: string; name?: string };
  return { id: json.voice_id, title: json.name ?? '' };
}

export async function ttsBytes(text: string, voiceId: string): Promise<Buffer> {
  const res = await check(
    await fetch(`${BASE}/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json', accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: env.ELEVENLABS_TTS_MODEL }),
    }),
    'tts',
  );
  return Buffer.from(await res.arrayBuffer());
}

/** Plan check: whether this key may create instant voice clones, and remaining characters. */
export async function subscription() {
  const res = await check(await fetch(`${BASE}/user/subscription`, { headers: auth() }), 'subscription');
  const j = (await res.json()) as { tier?: string; character_count?: number; character_limit?: number; can_use_instant_voice_cloning?: boolean };
  return {
    tier: j.tier ?? 'unknown',
    charactersLeft: Math.max(0, (j.character_limit ?? 0) - (j.character_count ?? 0)),
    canClone: !!j.can_use_instant_voice_cloning,
  };
}
