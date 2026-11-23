import sharp from 'sharp';
import { env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';

/** Anam REST client: create a custom avatar from one photo, and delete it (hard purge on withdrawal). */
const BASE = 'https://api.anam.ai/v1';
const SIDE = 1152; // Anam recommends a square image of at least 1152×1152
const MAX_BYTES = 4.5 * 1024 * 1024;

function auth() {
  if (!env.ANAM_API_KEY) throw notConfigured('anam');
  return { Authorization: `Bearer ${env.ANAM_API_KEY}` };
}

/** Square crop biased to the top (head + shoulders), padded if needed, JPEG under 4.5 MB. */
export async function prepareAnamImage(photo: Buffer): Promise<Buffer> {
  let quality = 92;
  for (;;) {
    const out = await sharp(photo).rotate().resize(SIDE, SIDE, { fit: 'cover', position: 'north' }).jpeg({ quality }).toBuffer();
    if (out.length <= MAX_BYTES || quality <= 60) return out;
    quality -= 8;
  }
}

export async function createAvatar(photo: Buffer, displayName: string): Promise<string> {
  const form = new FormData();
  form.set('displayName', displayName.slice(0, 50).padEnd(3, '_'));
  form.set('avatarModel', env.ANAM_AVATAR_MODEL);
  form.set('imageFile', new Blob([new Uint8Array(await prepareAnamImage(photo))], { type: 'image/jpeg' }), 'teacher.jpg');
  const res = await fetch(`${BASE}/avatars`, { method: 'POST', headers: auth(), body: form });
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).slice(0, 300);
    const hint = res.status === 422 ? ' Use a clear, front-facing photo of one person (head and shoulders, plain background).' : '';
    throw new Error(`Anam avatar creation failed (${res.status}): ${body}${hint}`);
  }
  const json = (await res.json()) as { id?: string };
  if (!json.id) throw new Error('Anam returned no avatar id');
  return json.id;
}

export async function deleteAvatar(id: string) {
  const res = await fetch(`${BASE}/avatars/${encodeURIComponent(id)}?hard=true`, { method: 'DELETE', headers: auth() });
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`Anam avatar delete failed (${res.status}): ${(await res.text().catch(() => '')).slice(0, 200)}`);
}
