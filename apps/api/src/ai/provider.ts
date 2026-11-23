import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import type { EmbeddingModel, LanguageModel } from 'ai';
import { configured, env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';

/**
 * Single place that picks the AI provider. Tests inject fakes with `setAiOverrides` so no paid API is ever called.
 */
const DEFAULT_MODELS = {
  google: { chat: 'gemini-flash-latest', embedding: 'gemini-embedding-001' },
  openai: { chat: 'gpt-5.6', embedding: 'text-embedding-3-small' },
} as const;

type Overrides = { chat?: LanguageModel; vision?: LanguageModel; embedding?: EmbeddingModel };
let overrides: Overrides = {};

export function setAiOverrides(o: Overrides) {
  overrides = o;
}

export function llmAvailable() {
  return !!overrides.chat || configured().llm;
}
export function embeddingsAvailable() {
  return !!overrides.embedding || configured().embeddings;
}

function google() {
  return createGoogleGenerativeAI({ apiKey: env.GOOGLE_GENERATIVE_AI_API_KEY });
}
function openai() {
  return createOpenAI({ apiKey: env.OPENAI_API_KEY });
}

export function chatModel(): LanguageModel {
  if (overrides.chat) return overrides.chat;
  if (!configured().llm) throw notConfigured('llm');
  const id = env.LLM_MODEL ?? DEFAULT_MODELS[env.LLM_PROVIDER].chat;
  return env.LLM_PROVIDER === 'google' ? google()(id) : openai()(id);
}

export function visionModel(): LanguageModel {
  if (overrides.vision ?? overrides.chat) return (overrides.vision ?? overrides.chat)!;
  if (!configured().llm) throw notConfigured('llm');
  const id = env.LLM_VISION_MODEL ?? env.LLM_MODEL ?? DEFAULT_MODELS[env.LLM_PROVIDER].chat;
  return env.LLM_PROVIDER === 'google' ? google()(id) : openai()(id);
}

export function embeddingModel(): EmbeddingModel {
  if (overrides.embedding) return overrides.embedding;
  if (!configured().embeddings) throw notConfigured('embeddings');
  const id = env.EMBEDDING_MODEL ?? DEFAULT_MODELS[env.EMBEDDING_PROVIDER].embedding;
  return env.EMBEDDING_PROVIDER === 'google' ? google().embedding(id) : openai().embedding(id);
}

/** Provider-specific options so the embedding size matches the vector index. */
export function embeddingProviderOptions() {
  return env.EMBEDDING_PROVIDER === 'google'
    ? { google: { outputDimensionality: env.EMBEDDING_DIMENSIONS } }
    : { openai: { dimensions: env.EMBEDDING_DIMENSIONS } };
}
