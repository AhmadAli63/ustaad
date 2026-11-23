import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ path: '.env.local' });

const opt = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined));

export const config = z
  .object({
    LIVEKIT_AGENT_NAME: z.string().default('ustaad-teacher'),
    USTAAD_API_URL: z.string().default('http://localhost:4000'),
    INTERNAL_API_KEY: z.string().default('change-me-long-random'),
    LEMONSLICE_API_KEY: opt,
    ANAM_API_KEY: opt,
    ANAM_AVATAR_MODEL: z.string().default('cara-4.1-express'),
    ELEVENLABS_API_KEY: opt,
    ELEVENLABS_TTS_MODEL: z.string().default('eleven_flash_v2_5'),
    ELEVENLABS_DEFAULT_VOICE_ID: opt,
    FISH_API_KEY: opt,
    FISH_TTS_MODEL: z.string().default('s2.1-pro-free'),
    FISH_DEFAULT_VOICE_ID: opt,
    CARTESIA_API_KEY: opt,
    CARTESIA_DEFAULT_VOICE_ID: opt,
    LLM_PROVIDER: z.enum(['google', 'openai']).default('google'),
    GOOGLE_API_KEY: opt,
    OPENAI_API_KEY: opt,
    AGENT_LLM_MODEL: opt,
    AGENT_STT_MODEL: z.string().default('deepgram/nova-3'),
    LESSON_MAX_MINUTES: z.coerce.number().default(10),
    IDLE_TIMEOUT_SECONDS: z.coerce.number().default(60),
  })
  .parse(process.env);
