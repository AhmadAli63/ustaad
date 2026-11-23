import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { detectSearchCapabilities, ensureSearchIndexes, searchCapabilities } from '../src/db/indexes.js';
import { Chunk, Material } from '../src/models/index.js';
import { approveMaterial } from '../src/routes/moderation.js';
import { hybridSearch } from '../src/services/search.js';
import { ingestMaterial } from '../src/workflows/ingest.js';
import { clearFakes, useFakeEmbeddings } from './fake-ai.js';
import { makeUser, makeWorld } from './helpers.js';

async function until<T>(fn: () => Promise<T>, ok: (v: T) => boolean, ms = 60_000) {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (ok(v) || Date.now() - start > ms) return v;
    await new Promise((r) => setTimeout(r, 1000));
  }
}

describe('Atlas Search path ($vectorSearch + $search)', () => {
  let caps = { atlasSearch: false };
  let courseId = '';

  beforeAll(async () => {
    caps = await detectSearchCapabilities().catch(() => ({ atlasSearch: false }));
    if (!caps.atlasSearch) return;
    useFakeEmbeddings();
    await ensureSearchIndexes({ wait: true, timeoutMs: 90_000 });
    const w = await makeWorld();
    courseId = String(w.course._id);
    const { user } = await makeUser('admin', w.uni._id);
    const m = await Material.create({
      universityId: w.uni._id, courseId: w.course._id, teacherId: w.teacher._id, uploadedBy: user._id,
      kind: 'past_paper', examType: 'final', year: 2025, title: 'Atlas final', mimeType: 'text/markdown', status: 'uploaded',
      inlineText: 'Q1. (8 marks) Processes hold a resource and wait in a circle forever.\nQ2. (5 marks) Explain the HTTP request and response cycle.',
    } as Record<string, unknown>);
    await ingestMaterial(String(m._id));
    await approveMaterial(String(m._id), false);
  }, 120_000);
  afterAll(() => clearFakes());

  it('vector + full-text legs both return results through the Atlas indexes', async (ctx) => {
    if (!caps.atlasSearch) ctx.skip();
    expect(searchCapabilities.atlasSearch).toBe(true);
    const res = await until(
      () => hybridSearch('deadlock', { courseId }, 5, { parse: false }),
      (r) => r.results.some((x) => x.vectorRank === 1),
    );
    expect(res.results[0]!.text).toMatch(/circle/);
    expect(res.results[0]!.vectorRank).toBe(1);

    const kw = await until(
      () => hybridSearch('HTTP response', { courseId }, 5, { parse: false }),
      (r) => r.results.some((x) => x.keywordRank !== null),
    );
    expect(kw.results.find((x) => x.keywordRank)?.text).toMatch(/HTTP/);
    expect(await Chunk.countDocuments({ courseId })).toBe(2);
  }, 120_000);
});
