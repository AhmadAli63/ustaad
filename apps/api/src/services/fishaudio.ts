import { encode } from '@msgpack/msgpack';
import { env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';

/** Fish Audio REST client: voice clone (`POST /model`), delete, and TTS bytes. `s2.1-pro-free` costs $0. */
const BASE = 'https://api.fish.audio';

function auth() {
  if (!env.FISH_API_KEY) throw notConfigured('fishaudio');
  return { Authorization: `Bearer ${env.FISH_API_KEY}` };
}

async function check(res: Response, what: string) {
  if (!res.ok) throw new Error(`Fish Audio ${what} failed (${res.status}): ${(await res.text().catch(() => '')).slice(0, 300)}`);
  return res;
}

export async function cloneVoice(opts: { clip: Buffer; filename: string; mimeType: string; name: string }) {
  const form = new FormData();
  form.set('type', 'tts');
  form.set('title', opts.name);
  form.set('train_mode', 'fast');
  form.set('visibility', 'private');
  form.set('description', 'Ustaad AI Teacher voice (consented)');
  form.set('voices', new Blob([new Uint8Array(opts.clip)], { type: opts.mimeType }), opts.filename);
  const res = await check(await fetch(`${BASE}/model`, { method: 'POST', headers: auth(), body: form }), 'clone');
  const json = (await res.json()) as { _id?: string; state?: string };
  if (!json._id) throw new Error('Fish Audio clone returned no model id');
  if (json.state === 'failed') throw new Error('Fish Audio could not train this voice sample');
  return json._id;
}

export async function deleteVoice(id: string) {
  const res = await fetch(`${BASE}/model/${encodeURIComponent(id)}`, { method: 'DELETE', headers: auth() });
  if (res.status === 404) return;
  await check(res, 'delete voice');
}

export async function ttsBytes(text: string, voiceId: string): Promise<Buffer> {
  const res = await check(
    await fetch(`${BASE}/v1/tts`, {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/json', model: env.FISH_TTS_MODEL },
      body: JSON.stringify({ text, reference_id: voiceId, format: 'mp3' }),
    }),
    'tts',
  );
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Zero-shot cloning: speak `text` in the voice of a reference clip (+ its transcript), without creating a voice model.
 * Works on Fish's free API tier, where `POST /model` is refused. Fish needs msgpack for binary audio.
 */
export async function ttsBytesWithReference(text: string, reference: { audio: Buffer; text: string }): Promise<Buffer> {
  const res = await check(
    await fetch(`${BASE}/v1/tts`, {
      method: 'POST',
      headers: { ...auth(), 'content-type': 'application/msgpack', model: env.FISH_TTS_MODEL },
      body: encode({ text, format: 'mp3', references: [{ audio: new Uint8Array(reference.audio), text: reference.text }] }),
    }),
    'tts',
  );
  return Buffer.from(await res.arrayBuffer());
}

/** Confirms a voice id exists and is usable with this API key (voices cloned on fish.audio's website work too). */
export async function getVoice(id: string): Promise<{ id: string; title: string }> {
  const res = await fetch(`${BASE}/model/${encodeURIComponent(id)}`, { headers: auth() });
  if (res.status === 404) throw new Error('No Fish Audio voice with that ID. Copy the ID from the voice page on fish.audio.');
  await check(res, 'voice lookup');
  const json = (await res.json()) as { _id: string; title?: string };
  return { id: json._id, title: json.title ?? '' };
}

/** Fish's free API tier cannot create clones (only use them); surface a clear next step instead of the raw 403. */
export function isCloneLimitError(err: unknown) {
  return err instanceof Error && /model creation limit|Top up API credit/i.test(err.message);
}
