import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { searchCapabilities } from '../src/db/indexes.js';
import { Chunk, Material } from '../src/models/index.js';
import { approveMaterial } from '../src/routes/moderation.js';
import { ingestMaterial } from '../src/workflows/ingest.js';
import { clearFakes, fakeChat, useFakeEmbeddings } from './fake-ai.js';
import { setAiOverrides } from '../src/ai/provider.js';
import { enroll, makeUser, makeWorld } from './helpers.js';

const OS_PAPER = `Operating Systems Final 2025
Q1. (8 marks) Four processes each hold one resource and wait for a resource held by the next process in a circle. Explain why none can proceed.
Q2. (6 marks) Compare FCFS and Round Robin scheduling with a Gantt chart of the given burst times.
Q3. (6 marks) Compute page faults for FIFO and LRU with three frames.`;

const OS_PAPER_2024 = `Operating Systems Final 2024
Q1. (8 marks) Processes hold resources and wait in a circular chain; explain the banker's algorithm safe state.
Q2. (6 marks) Explain paging and page fault handling with LRU.`;

async function addMaterial(w: Awaited<ReturnType<typeof makeWorld>>, uploadedBy: unknown, text: string, extra: Record<string, unknown>) {
  return Material.create({
    universityId: w.uni._id,
    courseId: w.course._id,
    teacherId: w.teacher._id,
    offeringId: w.offering._id,
    uploadedBy,
    mimeType: 'text/markdown',
    inlineText: text,
    status: 'uploaded',
    ...extra,
  } as Record<string, unknown>);
}

describe('ingestion pipeline + hybrid search (fake AI, in-memory vectors)', () => {
  let w: Awaited<ReturnType<typeof makeWorld>>;
  let student: Awaited<ReturnType<typeof makeUser>>;
  let mat2025: string;

  beforeAll(async () => {
    searchCapabilities.atlasSearch = false;
    useFakeEmbeddings();
    w = await makeWorld();
    await w.course.updateOne({ topics: ['Deadlocks', 'CPU scheduling algorithms', 'Virtual memory and page replacement'] });
    w.course.topics = ['Deadlocks', 'CPU scheduling algorithms', 'Virtual memory and page replacement'];
    student = await makeUser('student', w.uni._id);
    await enroll(student.user._id, w.offering._id);

    const m = await addMaterial(w, student.user._id, OS_PAPER, { kind: 'past_paper', examType: 'final', year: 2025, title: 'Final 2025' });
    mat2025 = String(m._id);
    const r = (await ingestMaterial(mat2025)) as { chunks: number; status: string };
    expect(r.chunks).toBe(3);
    expect(r.status).toBe('pending_review'); // students' uploads need review
    await approveMaterial(mat2025);

    const m2 = await addMaterial(w, student.user._id, OS_PAPER_2024, { kind: 'past_paper', examType: 'final', year: 2024, title: 'Final 2024' });
    await ingestMaterial(String(m2._id));
    await approveMaterial(String(m2._id));
  });
  afterAll(() => clearFakes());

  it('produces per-question chunks with labels, marks, topics and embeddings', async () => {
    const chunks = await Chunk.find({ materialId: mat2025 }).select('+embedding').sort({ order: 1 }).lean();
    expect(chunks.map((c) => c.sourceLabel)).toEqual(['Final 2025 · Q1', 'Final 2025 · Q2', 'Final 2025 · Q3']);
    expect(chunks[0]!.marks).toBe(8);
    expect(chunks[1]!.topics).toContain('CPU scheduling algorithms');
    expect(chunks[0]!.embedding).toHaveLength(Number(process.env.EMBEDDING_DIMENSIONS ?? 1536));
    expect(chunks.every((c) => c.status === 'approved')).toBe(true);
  });

  it('semantic search finds the deadlock question even though "deadlock" is not in it', async () => {
    const res = await student.agent.get('/api/search').query({ q: 'deadlock questions', courseId: String(w.course._id) });
    expect(res.status).toBe(200);
    expect(res.body.semantic).toBe(true);
    expect(res.body.results[0].text).toMatch(/hold one resource|circular chain/);
    expect(res.body.results[0].text).not.toMatch(/deadlock/i);
    expect(res.body.applied.kind).toBe('question');
  });

  it('applies filters from the query intent (year + exam type)', async () => {
    const res = await student.agent.get('/api/search').query({ q: 'paging finals 2024' });
    expect(res.body.applied).toMatchObject({ examType: 'final', year: 2024 });
    expect(res.body.results.every((r: { year: number }) => r.year === 2024)).toBe(true);
  });

  it('similar questions reports the years a near-duplicate appeared', async () => {
    const q1 = await Chunk.findOne({ materialId: mat2025, questionNumber: '1' }).lean();
    const res = await student.agent.get(`/api/search/similar/${q1!._id}`);
    expect(res.status).toBe(200);
    expect(res.body.appearedYears).toEqual([2024, 2025]);
    expect(res.body.summary).toMatch(/2 of the last 2 finals/);
    expect(res.body.similar[0].nearDuplicate).toBe(true);
  });

  it('topic frequency counts teacher questions per topic with years', async () => {
    const res = await student.agent.get(`/api/offerings/${w.offering._id}/topic-frequency`);
    const vm = res.body.items.find((i: { topic: string }) => i.topic === 'Virtual memory and page replacement');
    expect(vm.count).toBe(2);
    expect(vm.years).toEqual([2024, 2025]);
  });

  it('flags a re-upload of the same paper as a duplicate', async () => {
    const dup = await addMaterial(w, student.user._id, OS_PAPER, { kind: 'past_paper', examType: 'final', year: 2025, title: 'Final 2025 again' });
    const r = (await ingestMaterial(String(dup._id))) as { duplicateOf: string | null };
    expect(r.duplicateOf).toBe(mat2025);
  });

  it('pending chunks are never searchable', async () => {
    const res = await student.agent.get('/api/search').query({ q: 'scheduling', courseId: String(w.course._id) });
    const mats = new Set(res.body.results.map((r: { materialTitle: string }) => r.materialTitle));
    expect(mats.has('Final 2025 again')).toBe(false);
  });
});

describe('ingestion without AI keys', () => {
  it('falls back to heuristic splitting and keyword search', async () => {
    clearFakes();
    searchCapabilities.atlasSearch = false;
    const w = await makeWorld();
    const { user, agent } = await makeUser('student', w.uni._id);
    await enroll(user._id, w.offering._id);
    const m = await addMaterial(w, user._id, OS_PAPER, { kind: 'past_paper', examType: 'final', year: 2025, title: 'No-AI final' });
    const r = (await ingestMaterial(String(m._id))) as { chunks: number; warnings: string[] };
    expect(r.chunks).toBe(3);
    expect(r.warnings.join(' ')).toMatch(/No LLM/);
    await approveMaterial(String(m._id));
    const res = await agent.get('/api/search').query({ q: 'Gantt chart', courseId: String(w.course._id) });
    expect(res.body.semantic).toBe(false);
    expect(res.body.results[0].sourceLabel).toBe('Final 2025 · Q2');
  });

  it('uses LLM classification and keeps the uploader choice while flagging conflicts', async () => {
    searchCapabilities.atlasSearch = false;
    setAiOverrides({
      chat: fakeChat((p) =>
        p.includes('Split an exam')
          ? JSON.stringify({ questions: [{ number: '1', text: 'Explain HTTP.', marks: 5, topics: ['HTTP'] }] })
          : JSON.stringify({ courseCodeGuess: 'CSC999', examType: 'midterm', year: 2023, term: 'Fall', isPastPaper: true, topics: ['HTTP'], summary: 'A web midterm.' }),
      ),
    });
    const w = await makeWorld();
    const { user } = await makeUser('student', w.uni._id);
    const m = await addMaterial(w, user._id, 'Q1. Explain HTTP. (5 marks)\nQ2. x', { kind: 'past_paper', examType: 'final', year: 2025, title: 'LLM paper' });
    await ingestMaterial(String(m._id));
    const after = await Material.findById(m._id).lean();
    expect(after!.examType).toBe('final');
    expect(after!.aiSummary).toBe('A web midterm.');
    expect(after!.flags!.join(' ')).toMatch(/CSC999/);
    expect(after!.flags!.join(' ')).toMatch(/midterm/);
    clearFakes();
  });
});
