import { z } from 'zod';

const optional = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  WEB_URL: z.string().default('http://localhost:3000'),
  API_URL: z.string().default('http://localhost:4000'),
  INTERNAL_API_KEY: z.string().default('change-me-long-random'),
  JWT_SECRET: z.string().default('dev-only-insecure-secret'),
  ALLOWED_EMAIL_DOMAINS: optional,

  MONGODB_URI: z.string().default('mongodb://localhost:27018/ustaad?directConnection=true'),

  LLM_PROVIDER: z.enum(['google', 'openai']).default('google'),
  GOOGLE_GENERATIVE_AI_API_KEY: optional,
  OPENAI_API_KEY: optional,
  LLM_MODEL: optional,
  LLM_VISION_MODEL: optional,
  EMBEDDING_PROVIDER: z.enum(['google', 'openai']).default('openai'),
  EMBEDDING_MODEL: optional,
  EMBEDDING_DIMENSIONS: z.coerce.number().int().default(1536),

  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,

  LIVEKIT_URL: optional,
  LIVEKIT_API_KEY: optional,
  LIVEKIT_API_SECRET: optional,
  LIVEKIT_AGENT_NAME: z.string().default('ustaad-teacher'),
  LEMONSLICE_API_KEY: optional,
  ANAM_API_KEY: optional,
  ANAM_AVATAR_MODEL: z.string().default('cara-4.1-express'),
  /** anam | lemonslice | auto (auto prefers Anam, then LemonSlice) */
  AVATAR_PROVIDER: z.enum(['auto', 'anam', 'lemonslice']).default('auto'),
  FISH_API_KEY: optional,
  FISH_TTS_MODEL: z.string().default('s2.1-pro-free'),
  FISH_DEFAULT_VOICE_ID: optional,
  ELEVENLABS_API_KEY: optional,
  ELEVENLABS_TTS_MODEL: z.string().default('eleven_flash_v2_5'),
  ELEVENLABS_DEFAULT_VOICE_ID: optional,
  /** elevenlabs | fishaudio | cartesia | auto (auto prefers ElevenLabs, then Fish Audio, then Cartesia) */
  VOICE_PROVIDER: z.enum(['auto', 'elevenlabs', 'fishaudio', 'cartesia']).default('auto'),
  CARTESIA_API_KEY: optional,
  CARTESIA_DEFAULT_VOICE_ID: optional,
  CARTESIA_VERSION: z.string().default('2026-08-14'),
  LESSON_MAX_MINUTES: z.coerce.number().default(10),
  LESSON_DAILY_MINUTES_PER_STUDENT: z.coerce.number().default(20),
  LESSON_ALLOW_VOICE_ONLY_WITHOUT_AVATAR: z
    .string()
    .optional()
    .transform((v) => v === 'true'),

  N8N_BASE_URL: optional,
  N8N_WEBHOOK_INGEST: z.string().default('/webhook/ustaad-ingest'),
  N8N_WEBHOOK_PLAN: z.string().default('/webhook/ustaad-plan'),

  /** The tutor bot's WhatsApp number in international digits (e.g. 923001234567); enables "Connect WhatsApp". */
  WHATSAPP_BOT_NUMBER: z
    .string()
    .optional()
    .transform((v) => (v ? v.replace(/\D/g, '') || undefined : undefined)),

  YOUTUBE_API_KEY: optional,
  RESEND_API_KEY: optional,
  EMAIL_FROM: z.string().default('Ustaad <noreply@example.com>'),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,

  TUTOR_DAILY_MESSAGES: z.coerce.number().default(60),
  DISABLE_SCHEDULER: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
});

export type Env = z.infer<typeof schema>;

export let env: Env = schema.parse(process.env);

/** Re-read process.env (used by tests that tweak env vars). */
export function reloadEnv(): Env {
  env = schema.parse(process.env);
  return env;
}

export function configured() {
  const llmKey = env.LLM_PROVIDER === 'google' ? env.GOOGLE_GENERATIVE_AI_API_KEY : env.OPENAI_API_KEY;
  const embKey = env.EMBEDDING_PROVIDER === 'google' ? env.GOOGLE_GENERATIVE_AI_API_KEY : env.OPENAI_API_KEY;
  return {
    llm: Boolean(llmKey),
    embeddings: Boolean(embKey),
    cloudinary: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
    livekit: Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET),
    lemonslice: Boolean(env.LEMONSLICE_API_KEY),
    anam: Boolean(env.ANAM_API_KEY),
    cartesia: Boolean(env.CARTESIA_API_KEY),
    fishaudio: Boolean(env.FISH_API_KEY),
    elevenlabs: Boolean(env.ELEVENLABS_API_KEY),
    n8n: Boolean(env.N8N_BASE_URL),
    whatsapp: Boolean(env.WHATSAPP_BOT_NUMBER),
    youtube: Boolean(env.YOUTUBE_API_KEY),
    email: Boolean(env.RESEND_API_KEY),
    googleOAuth: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
  };
}

export type ServiceName = keyof ReturnType<typeof configured>;

export const ENV_HINT: Record<ServiceName, string> = {
  llm: 'GOOGLE_GENERATIVE_AI_API_KEY or OPENAI_API_KEY (matching LLM_PROVIDER)',
  embeddings: 'OPENAI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY (matching EMBEDDING_PROVIDER)',
  cloudinary: 'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET',
  livekit: 'LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET',
  lemonslice: 'LEMONSLICE_API_KEY',
  anam: 'ANAM_API_KEY',
  cartesia: 'CARTESIA_API_KEY',
  fishaudio: 'FISH_API_KEY',
  elevenlabs: 'ELEVENLABS_API_KEY',
  n8n: 'N8N_BASE_URL',
  whatsapp: 'WHATSAPP_BOT_NUMBER (plus the WAHA + Chatwoot + n8n stack: see docs/WHATSAPP.md)',
  youtube: 'YOUTUBE_API_KEY',
  email: 'RESEND_API_KEY',
  googleOAuth: 'GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET',
};

export type VoiceProvider = 'elevenlabs' | 'fishaudio' | 'cartesia';
export type AvatarProvider = 'anam' | 'lemonslice';

/** Voice-clone provider in use (null = none configured → stock voice). */
export function voiceProvider(): VoiceProvider | null {
  const c = configured();
  if (env.VOICE_PROVIDER === 'elevenlabs') return c.elevenlabs ? 'elevenlabs' : null;
  if (env.VOICE_PROVIDER === 'fishaudio') return c.fishaudio ? 'fishaudio' : null;
  if (env.VOICE_PROVIDER === 'cartesia') return c.cartesia ? 'cartesia' : null;
  return c.elevenlabs ? 'elevenlabs' : c.fishaudio ? 'fishaudio' : c.cartesia ? 'cartesia' : null;
}

/** Talking-avatar video provider in use (null = voice-only lessons). */
export function avatarProvider(): AvatarProvider | null {
  const c = configured();
  if (env.AVATAR_PROVIDER === 'anam') return c.anam ? 'anam' : null;
  if (env.AVATAR_PROVIDER === 'lemonslice') return c.lemonslice ? 'lemonslice' : null;
  return c.anam ? 'anam' : c.lemonslice ? 'lemonslice' : null;
}
