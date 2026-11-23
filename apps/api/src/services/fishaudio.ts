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
