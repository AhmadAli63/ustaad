import { Types } from 'mongoose';
import { cosine, embedOne } from '../ai/embeddings.js';
import { embeddingsAvailable } from '../ai/provider.js';
import { searchCapabilities, TEXT_INDEX, VECTOR_INDEX } from '../db/indexes.js';
import { logger } from '../lib/logger.js';
import { parseIntent, rrfMerge, snippet } from '../lib/rank.js';
import { Chunk, Material, Teacher } from '../models/index.js';

export type SearchFilters = {
  universityId?: string;
  courseId?: string;
  teacherId?: string;
  kind?: 'question' | 'note';
  examType?: string;
  year?: number;
  status?: string;
  excludeIds?: string[];
};

export type SearchHit = {
  chunkId: string;
  materialId: string;
  sourceLabel: string;
  text: string;
  snippet: string;
  terms: string[];
  kind: string;
  examType?: string;
  year?: number;
  marks?: number;
  questionNumber?: string;
  topics: string[];
  courseId: string;
  teacherId: string;
  score: number;
  vectorRank: number | null;
  keywordRank: number | null;
  materialTitle?: string;
};

const oid = (s: string) => new Types.ObjectId(s);

function mongoFilter(f: SearchFilters) {
  const m: Record<string, unknown> = { status: f.status ?? 'approved' };
  if (f.universityId) m.universityId = oid(f.universityId);
  if (f.courseId) m.courseId = oid(f.courseId);
  if (f.teacherId) m.teacherId = oid(f.teacherId);
  if (f.kind) m.kind = f.kind;
  if (f.examType) m.examType = f.examType;
  if (f.year) m.year = f.year;
  return m;
}

type RawChunk = {
  _id: Types.ObjectId;
  materialId: Types.ObjectId;
  courseId: Types.ObjectId;
  teacherId: Types.ObjectId;
  text: string;
  sourceLabel: string;
  kind: string;
  examType?: string;
  year?: number;
  marks?: number;
  questionNumber?: string;
  topics: string[];
  vscore?: number;
};
const PROJECT = { embedding: 0 };

/** $vectorSearch when Atlas Search is available; otherwise brute-force cosine over the filtered set (dev fallback). */
export async function vectorSearch(vector: number[], f: SearchFilters, limit: number, numCandidates = limit * 15) {
  const filter = mongoFilter(f);
  const exclude = (f.excludeIds ?? []).map(oid);
  if (searchCapabilities.atlasSearch) {
    try {
      const rows = await Chunk.aggregate<RawChunk>([
        { $vectorSearch: { index: VECTOR_INDEX, path: 'embedding', queryVector: vector, numCandidates, limit: limit + exclude.length, filter } },
        { $addFields: { vscore: { $meta: 'vectorSearchScore' } } },
        ...(exclude.length ? [{ $match: { _id: { $nin: exclude } } }] : []),
        { $limit: limit },
        { $project: PROJECT },
      ]);
      // cosine index scores are normalised to (1 + cos) / 2
      return rows.map((r) => ({ ...r, cos: 2 * (r.vscore ?? 0) - 1 }));
    } catch (err) {
      logger.warn({ err }, '$vectorSearch failed; using in-memory cosine');
    }
  }
  const pool = await Chunk.find({ ...filter, embedding: { $exists: true }, ...(exclude.length ? { _id: { $nin: exclude } } : {}) })
    .select('+embedding')
    .limit(3000)
    .lean<(RawChunk & { embedding: number[] })[]>();
  return pool
    .map(({ embedding, ...r }) => ({ ...r, cos: cosine(vector, embedding) }))
    .sort((a, b) => b.cos - a.cos)
    .slice(0, limit);
}

export async function keywordSearch(q: string, f: SearchFilters, limit: number): Promise<RawChunk[]> {
  const filter = mongoFilter(f);
  if (searchCapabilities.atlasSearch) {
    try {
      const equals = Object.entries(filter).map(([path, value]) => ({ equals: { path, value } }));
      return await Chunk.aggregate<RawChunk>([
        {
          $search: {
            index: TEXT_INDEX,
            compound: {
              must: [{ text: { query: q, path: ['text', 'topics'], fuzzy: { maxEdits: 1, prefixLength: 2 } } }],
              filter: equals,
            },
          },
        },
        { $limit: limit },
        { $project: PROJECT },
      ]);
    } catch (err) {
      logger.warn({ err }, '$search failed; using $text');
    }
  }
  return Chunk.find({ ...filter, $text: { $search: q } }, { score: { $meta: 'textScore' } })
    .sort({ score: { $meta: 'textScore' } })
    .limit(limit)
    .lean<RawChunk[]>();
}

/** Hybrid search: intent parse → vector + keyword → RRF. */
export async function hybridSearch(
  rawQuery: string,
  filters: SearchFilters,
  limit = 10,
  opts: { parse?: boolean } = { parse: true },
) {
  let query = rawQuery;
  const applied: Record<string, unknown> = {};
  const f = { ...filters };
  if (opts.parse !== false) {
    const teacherFilter: Record<string, unknown> = {};
    if (f.universityId) teacherFilter.universityId = f.universityId;
    const teachers = await Teacher.find(teacherFilter).select('name').lean();
    const intent = parseIntent(rawQuery, teachers.map((t) => ({ id: String(t._id), name: t.name })));
    query = intent.query;
    if (intent.teacherId && !f.teacherId) f.teacherId = applied.teacherId = intent.teacherId;
    if (intent.examType && !f.examType) f.examType = applied.examType = intent.examType;
    if (intent.year && !f.year) f.year = applied.year = intent.year;
    if (intent.kind && !f.kind) f.kind = applied.kind = intent.kind;
  }

  const [vec, kw] = await Promise.all([
    embeddingsAvailable()
      ? embedOne(query)
          .then((v) => vectorSearch(v, f, limit * 3, limit * 15))
          .catch((err) => {
            logger.warn({ err }, 'Vector leg failed');
            return [];
          })
      : Promise.resolve([]),
    keywordSearch(query, f, limit * 3).catch((err) => {
      logger.warn({ err }, 'Keyword leg failed');
      return [] as RawChunk[];
    }),
  ]);

  const byId = new Map<string, RawChunk>();
  for (const r of [...vec, ...kw]) byId.set(String(r._id), r);
  const fused = rrfMerge([vec.map((r) => ({ id: String(r._id) })), kw.map((r) => ({ id: String(r._id) }))]).slice(0, limit);

  const materials = await Material.find({ _id: { $in: [...new Set(fused.map((x) => String(byId.get(x.id)!.materialId)))] } })
    .select('title')
    .lean();
  const titles = new Map(materials.map((m) => [String(m._id), m.title]));

  const results: SearchHit[] = fused.map(({ id, score, ranks }) => {
    const c = byId.get(id)!;
    const sn = snippet(c.text, query);
    return {
      chunkId: id,
      materialId: String(c.materialId),
      materialTitle: titles.get(String(c.materialId)),
      sourceLabel: c.sourceLabel,
      text: c.text,
      snippet: sn.snippet,
      terms: sn.terms,
      kind: c.kind,
      examType: c.examType,
      year: c.year,
      marks: c.marks,
      questionNumber: c.questionNumber,
      topics: c.topics,
      courseId: String(c.courseId),
      teacherId: String(c.teacherId),
      score,
      vectorRank: ranks[0] ?? null,
      keywordRank: ranks[1] ?? null,
    };
  });
  return { query, applied, semantic: embeddingsAvailable(), results };
}

export const NEAR_DUPLICATE_COS = 0.88;

/** Similar questions to a chunk + how many distinct years a near-duplicate appeared. */
export async function similarQuestions(chunkId: string, limit = 8) {
  const chunk = await Chunk.findById(chunkId).select('+embedding').lean<RawChunk & { embedding?: number[]; universityId: Types.ObjectId; status: string }>();
  if (!chunk) return null;
  const base = { courseId: String(chunk.courseId), kind: 'question' as const, excludeIds: [chunkId] };
  const hits: (RawChunk & { cos: number })[] = chunk.embedding?.length
    ? await vectorSearch(chunk.embedding, base, limit)
    : (await keywordSearch(chunk.text.slice(0, 200), base, limit)).map((h) => ({ ...h, cos: 0 }));

  const near = hits.filter((h) => h.cos >= NEAR_DUPLICATE_COS);
  const years = new Set<number>([...(chunk.year ? [chunk.year] : []), ...near.map((h) => h.year).filter((y): y is number => !!y)]);
  const examType = chunk.examType;
  const papers = examType
    ? await Material.distinct('year', { courseId: chunk.courseId, teacherId: chunk.teacherId, examType: examType as 'final', status: 'approved' })
    : [];
  const lastN = (papers as number[]).filter(Boolean).sort((a, b) => b - a).slice(0, 5);
  const inLast = lastN.filter((y) => years.has(y)).length;
  const label = examType ? `${examType === 'quiz' ? 'quizzes' : `${examType}s`}` : 'papers';
  return {
    chunk: { chunkId, sourceLabel: chunk.sourceLabel, text: chunk.text, year: chunk.year, examType },
    appearedYears: [...years].sort(),
    appearedCount: years.size,
    summary:
      lastN.length && years.size > 1
        ? `This topic appeared in ${inLast} of the last ${lastN.length} ${label}.`
        : years.size > 1
          ? `Similar questions appeared in ${years.size} different years.`
          : 'No near-duplicate questions found in other years.',
    similar: hits.map((h) => ({
      chunkId: String(h._id),
      materialId: String(h.materialId),
      sourceLabel: h.sourceLabel,
      text: h.text,
      year: h.year,
      examType: h.examType,
      similarity: Math.round(h.cos * 100) / 100,
      nearDuplicate: h.cos >= NEAR_DUPLICATE_COS,
    })),
  };
}

/** [{topic, count, years}] for a teacher's past-paper questions in a course. */
export async function topicFrequency(courseId: string, teacherId: string, limit = 30) {
  const rows = await Chunk.aggregate<{ _id: string; count: number; years: (number | null)[] }>([
    { $match: { courseId: oid(courseId), teacherId: oid(teacherId), kind: 'question', status: 'approved' } },
    { $unwind: '$topics' },
    { $group: { _id: '$topics', count: { $sum: 1 }, years: { $addToSet: '$year' } } },
    { $sort: { count: -1, _id: 1 } },
    { $limit: limit },
  ]);
  return rows.map((r) => ({ topic: r._id, count: r.count, years: r.years.filter((y): y is number => !!y).sort() }));
}
