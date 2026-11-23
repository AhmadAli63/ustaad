import { Router } from 'express';
import mongoose from 'mongoose';
import { configured, env } from '../config/env.js';
import { dbReady } from '../db/connect.js';

export const healthRouter = Router();

async function searchIndexStatus() {
  if (!dbReady()) return { vector: 'unknown', text: 'unknown' } as const;
  try {
    const coll = mongoose.connection.db!.collection('chunks');
    const idx = (await coll.listSearchIndexes().toArray()) as Array<{ name: string; status?: string }>;
    const vector = idx.find((i) => i.name === 'chunk_vector');
    const text = idx.find((i) => i.name === 'chunk_text');
    return { vector: vector?.status ?? 'missing', text: text?.status ?? 'missing' };
  } catch {
    return { vector: 'unsupported', text: 'unsupported' };
  }
}

healthRouter.get('/health', async (_req, res) => {
  const indexes = await searchIndexStatus();
  res.json({
    ok: true,
    env: env.NODE_ENV,
    db: dbReady() ? 'connected' : 'disconnected',
    vectorIndex: indexes.vector,
    textIndex: indexes.text,
    services: configured(),
    llmProvider: env.LLM_PROVIDER,
    embeddingProvider: env.EMBEDDING_PROVIDER,
    embeddingDimensions: env.EMBEDDING_DIMENSIONS,
  });
});
