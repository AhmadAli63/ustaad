import { env } from '../config/env.js';
import { Setting } from '../models/index.js';

export const SETTING_KEYS = { allowVoiceOnly: 'lessons.allowVoiceOnlyWithoutAvatar' } as const;

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await Setting.findOne({ key }).lean();
  return (s?.value as T) ?? fallback;
}

export async function setSetting(key: string, value: unknown) {
  await Setting.updateOne({ key }, { value }, { upsert: true });
}

/** When a teacher has no ready avatar (none/withdrawn/failed): run voice-only lessons, or refuse (default). */
export const allowVoiceOnlyWithoutAvatar = () =>
  getSetting<boolean>(SETTING_KEYS.allowVoiceOnly, env.LESSON_ALLOW_VOICE_ONLY_WITHOUT_AVATAR ?? false);
