import { createGoogleGenerativeAI } from '@ai-sdk/google';
import type { EmbeddingModel, LanguageModel } from 'ai';
import { configured, env } from '../config/env.js';
import { notConfigured } from '../lib/errors.js';

/**
 * Single place that builds the AI models (Google Gemini). Tests inject fakes with `setAiOverrides` so no paid API
 * is ever called.
 */
const DEFAULT_CHAT_MODEL = 'gemini-flash-latest';
const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-001';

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

export function chatModel(): LanguageModel {
  if (overrides.chat) return overrides.chat;
  if (!configured().llm) throw notConfigured('llm');
  return google()(env.LLM_MODEL ?? DEFAULT_CHAT_MODEL);
}

export function visionModel(): LanguageModel {
  if (overrides.vision ?? overrides.chat) return (overrides.vision ?? overrides.chat)!;
  if (!configured().llm) throw notConfigured('llm');
  return google()(env.LLM_VISION_MODEL ?? env.LLM_MODEL ?? DEFAULT_CHAT_MODEL);
}

export function embeddingModel(): EmbeddingModel {
  if (overrides.embedding) return overrides.embedding;
  if (!configured().embeddings) throw notConfigured('embeddings');
  return google().embedding(env.EMBEDDING_MODEL ?? DEFAULT_EMBEDDING_MODEL);
}

/** Makes the embedding size match the vector index. */
export function embeddingProviderOptions() {
  return { google: { outputDimensionality: env.EMBEDDING_DIMENSIONS } };
}
