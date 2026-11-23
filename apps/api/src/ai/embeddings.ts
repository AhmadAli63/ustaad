import { embedMany } from 'ai';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { embeddingModel, embeddingProviderOptions } from './provider.js';

const BATCH = 64;

async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const wait = 500 * 2 ** i + Math.random() * 250;
      logger.warn({ err, attempt: i + 1 }, `Embedding batch failed; retrying in ${Math.round(wait)}ms`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw lastErr;
}

/** Embed texts in batches of 64 with exponential backoff. Vectors are L2-normalised for cosine similarity. */
export async function embed(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH) {
    const values = texts.slice(i, i + BATCH).map((t) => t.slice(0, 8000));
    const { embeddings } = await withRetry(() =>
      embedMany({
        model: embeddingModel(),
        values,
        maxRetries: 0,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        providerOptions: embeddingProviderOptions() as any,
      }),
    );
    for (const e of embeddings) {
      if (e.length !== env.EMBEDDING_DIMENSIONS) {
        throw new Error(`Embedding has ${e.length} dims but EMBEDDING_DIMENSIONS=${env.EMBEDDING_DIMENSIONS}`);
      }
      out.push(normalize(e));
    }
  }
  return out;
}

export async function embedOne(text: string): Promise<number[]> {
  return (await embed([text]))[0]!;
}

export function normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}
