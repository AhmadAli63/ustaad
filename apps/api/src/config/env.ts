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

  GOOGLE_GENERATIVE_AI_API_KEY: optional,
  LLM_MODEL: optional,
  LLM_VISION_MODEL: optional,
  EMBEDDING_MODEL: optional,
  EMBEDDING_DIMENSIONS: z.coerce.number().int().default(768),

  CLOUDINARY_CLOUD_NAME: optional,
  CLOUDINARY_API_KEY: optional,
  CLOUDINARY_API_SECRET: optional,

  LIVEKIT_URL: optional,
  LIVEKIT_API_KEY: optional,
  LIVEKIT_API_SECRET: optional,
  LIVEKIT_AGENT_NAME: z.string().default('ustaad-teacher'),
  ANAM_API_KEY: optional,
  ANAM_AVATAR_MODEL: z.string().default('cara-4.1-express'),
  FISH_API_KEY: optional,
  FISH_TTS_MODEL: z.string().default('s2.1-pro-free'),
  FISH_DEFAULT_VOICE_ID: optional,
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
  return {
    llm: Boolean(env.GOOGLE_GENERATIVE_AI_API_KEY),
    embeddings: Boolean(env.GOOGLE_GENERATIVE_AI_API_KEY),
    cloudinary: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
    livekit: Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET),
    anam: Boolean(env.ANAM_API_KEY),
    fishaudio: Boolean(env.FISH_API_KEY),
    n8n: Boolean(env.N8N_BASE_URL),
    whatsapp: Boolean(env.WHATSAPP_BOT_NUMBER),
  };
}

export type ServiceName = keyof ReturnType<typeof configured>;

export const ENV_HINT: Record<ServiceName, string> = {
  llm: 'GOOGLE_GENERATIVE_AI_API_KEY',
  embeddings: 'GOOGLE_GENERATIVE_AI_API_KEY',
  cloudinary: 'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET',
  livekit: 'LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET',
  anam: 'ANAM_API_KEY',
  fishaudio: 'FISH_API_KEY',
  n8n: 'N8N_BASE_URL',
  whatsapp: 'WHATSAPP_BOT_NUMBER (plus the WAHA + Chatwoot + n8n stack: see docs/WHATSAPP.md)',
};

export type VoiceProvider = 'fishaudio';
export type AvatarProvider = 'anam';

/** Voice provider in use (null = none configured → stock voice). */
export function voiceProvider(): VoiceProvider | null {
  return configured().fishaudio ? 'fishaudio' : null;
}

/** Talking-avatar video provider in use (null = voice-only lessons). */
export function avatarProvider(): AvatarProvider | null {
  return configured().anam ? 'anam' : null;
}
