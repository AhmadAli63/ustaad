import { env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';

/** Thin Cartesia REST client (voice clone, delete, TTS bytes). API version pinned via CARTESIA_VERSION. */
const BASE = 'https://api.cartesia.ai';

function headers(extra: Record<string, string> = {}) {
  if (!env.CARTESIA_API_KEY) throw notConfigured('cartesia');
  return { Authorization: `Bearer ${env.CARTESIA_API_KEY}`, 'Cartesia-Version': env.CARTESIA_VERSION, ...extra };
}

async function check(res: Response, what: string) {
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Cartesia ${what} failed (${res.status}): ${text.slice(0, 300)}`);
  }
  return res;
}

export async function cloneVoice(opts: { clip: Buffer; filename: string; mimeType: string; name: string; language?: string }) {
  const form = new FormData();
  form.set('clip', new Blob([new Uint8Array(opts.clip)], { type: opts.mimeType }), opts.filename);
  form.set('name', opts.name);
  form.set('language', opts.language ?? 'en');
  form.set('description', 'Ustaad AI Teacher voice (consented)');
  const res = await check(await fetch(`${BASE}/voices/clone`, { method: 'POST', headers: headers(), body: form }), 'clone');
  const json = (await res.json()) as { id: string };
  if (!json.id) throw new Error('Cartesia clone returned no voice id');
  return json.id;
}

export async function deleteVoice(id: string) {
  const res = await fetch(`${BASE}/voices/${encodeURIComponent(id)}`, { method: 'DELETE', headers: headers() });
  if (res.status === 404) return; // already gone
  await check(res, 'delete voice');
}

export async function ttsBytes(text: string, voiceId: string): Promise<Buffer> {
  const res = await check(
    await fetch(`${BASE}/tts/bytes`, {
      method: 'POST',
      headers: headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({
        model_id: 'sonic-3',
        transcript: text,
        voice: { id: voiceId },
        language: 'en',
        output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
      }),
    }),
    'tts',
  );
  return Buffer.from(await res.arrayBuffer());
}
