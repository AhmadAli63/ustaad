import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';

export const VECTOR_INDEX = 'chunk_vector';
export const TEXT_INDEX = 'chunk_text';

type SearchIndexInfo = { name: string; status?: string; queryable?: boolean; latestDefinition?: unknown };

function vectorDefinition(dimensions: number) {
  return {
    fields: [
      { type: 'vector', path: 'embedding', numDimensions: dimensions, similarity: 'cosine' },
      ...['universityId', 'courseId', 'teacherId', 'status', 'kind', 'examType', 'year'].map((path) => ({
        type: 'filter',
        path,
      })),
    ],
  };
}

const textDefinition = {
  mappings: {
    dynamic: false,
    fields: {
      text: { type: 'string' },
      topics: { type: 'string' },
      universityId: { type: 'objectId' },
      courseId: { type: 'objectId' },
      teacherId: { type: 'objectId' },
      status: { type: 'token' },
      kind: { type: 'token' },
      examType: { type: 'token' },
      year: { type: 'number' },
    },
  },
};

/** Whether `$search` / `$vectorSearch` are available; cached after the first ensure call. */
export const searchCapabilities = { atlasSearch: false };

export async function ensureCollections() {
  const db = mongoose.connection.db!;
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  if (!existing.has('chunks')) await db.createCollection('chunks');
}

/** Idempotently create the vector + text indexes. Falls back to a classic `$text` index if Atlas Search is unavailable. */
export async function ensureSearchIndexes({ wait = true, timeoutMs = 120_000 } = {}) {
  await ensureCollections();
  const coll = mongoose.connection.db!.collection('chunks');

  let existing: SearchIndexInfo[];
  try {
    existing = (await coll.listSearchIndexes().toArray()) as SearchIndexInfo[];
  } catch (err) {
    logger.warn({ err }, 'Atlas Search not available; using $text fallback and in-memory vector scoring');
    searchCapabilities.atlasSearch = false;
    return { atlasSearch: false };
  }
  searchCapabilities.atlasSearch = true;

  const names = new Set(existing.map((i) => i.name));
  const vector = existing.find((i) => i.name === VECTOR_INDEX);
  const currentDims = (
    vector?.latestDefinition as { fields?: Array<{ numDimensions?: number }> } | undefined
  )?.fields?.find((f) => f.numDimensions)?.numDimensions;

  if (!names.has(VECTOR_INDEX)) {
    await coll.createSearchIndex({
      name: VECTOR_INDEX,
      type: 'vectorSearch',
      definition: vectorDefinition(env.EMBEDDING_DIMENSIONS),
    });
    logger.info(`Created search index ${VECTOR_INDEX}`);
  } else if (currentDims && currentDims !== env.EMBEDDING_DIMENSIONS) {
    await coll.updateSearchIndex(VECTOR_INDEX, vectorDefinition(env.EMBEDDING_DIMENSIONS));
    logger.warn(`Updated ${VECTOR_INDEX} dimensions ${currentDims} -> ${env.EMBEDDING_DIMENSIONS}`);
  }
  if (!names.has(TEXT_INDEX)) {
    await coll.createSearchIndex({ name: TEXT_INDEX, type: 'search', definition: textDefinition });
    logger.info(`Created search index ${TEXT_INDEX}`);
  }

  if (wait) {
    const start = Date.now();
    for (;;) {
      const all = (await coll.listSearchIndexes().toArray()) as SearchIndexInfo[];
      const ours = all.filter((i) => i.name === VECTOR_INDEX || i.name === TEXT_INDEX);
      if (ours.length === 2 && ours.every((i) => i.queryable || i.status === 'READY')) break;
      if (Date.now() - start > timeoutMs) {
        logger.warn({ ours }, 'Search indexes not ready before timeout; they will finish building in the background');
        break;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  return { atlasSearch: true };
}

/** Detect search capability without creating anything (used at server boot). */
export async function detectSearchCapabilities() {
  try {
    await mongoose.connection.db!.collection('chunks').listSearchIndexes().toArray();
    searchCapabilities.atlasSearch = true;
  } catch {
    searchCapabilities.atlasSearch = false;
  }
  return searchCapabilities;
}
