import { Types } from 'mongoose';
import { embed } from '../ai/embeddings.js';
import { extractTextFrom } from '../ai/extract.js';
import { embeddingsAvailable, llmAvailable } from '../ai/provider.js';
import { classifyDocument, splitQuestions, tagChunks, type Classification } from '../ai/structure.js';
import { logger } from '../lib/logger.js';
import { chunkNotes, matchTopics, sourceLabel, splitQuestionsHeuristic } from '../lib/text.js';
import { Chunk, Course, Material, User } from '../models/index.js';
import { notifyModerators } from '../services/notifications.js';
import { vectorSearch } from '../services/search.js';
import { getFileBuffer } from '../services/storage.js';

export const DUPLICATE_COS = 0.97;
export const DUPLICATE_SHARE = 0.7;

type Draft = { kind: 'question' | 'note'; text: string; questionNumber?: string; marks?: number; topics: string[]; heading?: string };

/**
 * Section 8.1 pipeline: extract → classify → split → embed → insert chunks → duplicate check → review/auto-approve.
 * Degrades without AI keys: heuristic splitting/topics and no embeddings (keyword search still works).
 */
export async function ingestMaterial(materialId: string, opts: { skipDuplicateCheck?: boolean } = {}) {
  const material = await Material.findById(materialId).select('+inlineText');
  if (!material) throw new Error(`Material ${materialId} not found`);
  if (material.status === 'approved' && !opts.skipDuplicateCheck) return { materialId, skipped: 'already approved' };

  material.status = 'processing';
  material.error = undefined;
  await material.save();

  try {
    const course = await Course.findById(material.courseId).lean();
    if (!course) throw new Error('Course not found');
    const warnings: string[] = [];

    // 1-2. text
    let text: string;
    let method = 'inline';
    if (material.inlineText) text = material.inlineText;
    else {
      const buf = await getFileBuffer(material.filePublicId, material.fileResourceType ?? 'raw', material.fileUrl);
      const ex = await extractTextFrom(buf, material.mimeType);
      text = ex.text;
      method = ex.method;
      warnings.push(...ex.warnings);
      if (ex.pages) material.pages = ex.pages;
    }
    text = text.replaceAll('\u0000', '').trim();
    if (text.length < 20) throw new Error(warnings[0] ?? 'Could not read any text from this file');
    material.extractedTextPreview = text.slice(0, 1500);

    // 3. classify
    const ai = llmAvailable();
    let cls: Classification | null = null;
    if (ai) {
      try {
        cls = await classifyDocument(text, { courseCode: course.code, courseTitle: course.title, syllabus: course.topics });
        material.aiClassification = cls;
        material.aiSummary = cls.summary;
        const flags: string[] = [];
        if (cls.courseCodeGuess && cls.courseCodeGuess.replace(/\s/g, '').toUpperCase() !== course.code.toUpperCase()) {
          flags.push(`AI read course code ${cls.courseCodeGuess}, uploader chose ${course.code}`);
        }
        if (cls.examType && material.examType && cls.examType !== material.examType) {
          flags.push(`AI thinks this is a ${cls.examType}, uploader chose ${material.examType}`);
        }
        if (cls.year && material.year && cls.year !== material.year) flags.push(`AI read year ${cls.year}, uploader chose ${material.year}`);
        if (material.kind === 'notes' && cls.isPastPaper) flags.push('AI thinks this is a past paper, uploader chose notes');
        // keep the uploader's choice; fill gaps only
        material.examType ??= cls.examType ?? undefined;
        material.year ??= cls.year ?? undefined;
        material.term ??= cls.term ?? undefined;
        material.flags = flags;
      } catch (err) {
        logger.warn({ err }, 'Classification failed; continuing without it');
        warnings.push('AI classification failed');
      }
    } else warnings.push('No LLM configured: used rule-based splitting and topics');

    // 4. split
    const isPaper = ['past_paper', 'quiz', 'assignment'].includes(material.kind);
    let drafts: Draft[] = [];
    if (isPaper) {
      let qs: { number: string; text: string; marks?: number | null; topics: string[] }[] = [];
      if (ai) {
        try {
          qs = await splitQuestions(text, course.topics);
        } catch (err) {
          logger.warn({ err }, 'LLM question split failed; using heuristic');
        }
      }
      if (!qs.length) qs = splitQuestionsHeuristic(text).map((q) => ({ ...q, topics: matchTopics(q.text, course.topics) }));
      drafts = qs.map((q) => ({
        kind: 'question',
        text: q.text,
        questionNumber: q.number,
        marks: q.marks ?? undefined,
        topics: q.topics.length ? q.topics : matchTopics(q.text, course.topics),
      }));
    }
    if (!drafts.length) {
      const notes = chunkNotes(text);
      let tags: string[][] = notes.map((n) => matchTopics(n.text, course.topics));
      if (ai && notes.length) {
        try {
          const llmTags = await tagChunks(notes.map((n) => n.text), course.topics);
          tags = tags.map((t, i) => (llmTags[i]?.length ? llmTags[i]! : t));
        } catch (err) {
          logger.warn({ err }, 'Chunk tagging failed; using keyword topics');
        }
      }
      drafts = notes.map((n, i) => ({ kind: 'note', text: n.text, heading: n.heading, topics: tags[i] ?? [] }));
    }
    if (!drafts.length) throw new Error('No content chunks could be produced');

    material.topics = [...new Set([...(cls?.topics ?? []), ...drafts.flatMap((d) => d.topics)])].slice(0, 12);

    // 5. embed + insert
    const vectors = embeddingsAvailable()
      ? await embed(drafts.map((d) => `${d.topics.join(', ')}\n${d.text}`))
      : null;
    if (!vectors) warnings.push('No embedding key: chunks are keyword-searchable only');

    await Chunk.deleteMany({ materialId: material._id });
    const docs = drafts.map((d, i) => ({
      materialId: material._id,
      universityId: material.universityId,
      courseId: material.courseId,
      teacherId: material.teacherId,
      kind: d.kind,
      examType: d.kind === 'question' ? material.examType : undefined,
      year: material.year,
      status: 'pending_review',
      text: d.text,
      questionNumber: d.questionNumber,
      marks: d.marks,
      topics: d.topics,
      embedding: vectors?.[i],
      sourceLabel: sourceLabel({ kind: material.kind, examType: material.examType, year: material.year, questionNumber: d.questionNumber, heading: d.heading, title: material.title }),
      order: i,
    }));
    const inserted = await Chunk.insertMany(docs);

    // 6. duplicate check against approved questions in the same course
    if (!opts.skipDuplicateCheck && vectors) {
      const qIdx = docs.map((d, i) => (d.kind === 'question' ? i : -1)).filter((i) => i >= 0);
      if (qIdx.length) {
        const votes = new Map<string, number>();
        for (const i of qIdx) {
          const [top] = await vectorSearch(vectors[i]!, { courseId: String(material.courseId), kind: 'question', status: 'approved' }, 1, 50);
          if (top && top.cos >= DUPLICATE_COS) votes.set(String(top.materialId), (votes.get(String(top.materialId)) ?? 0) + 1);
        }
        const [bestId, n] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
        if (bestId && n! / qIdx.length > DUPLICATE_SHARE) {
          material.duplicateOf = new Types.ObjectId(bestId);
          material.flags = [...(material.flags ?? []), `${n} of ${qIdx.length} questions match an existing paper`];
        }
      }
    }

    // 7. review or auto-approve
    const uploader = await User.findById(material.uploadedBy).select('role').lean();
    const trusted = uploader && ['moderator', 'teacher', 'admin'].includes(uploader.role) && !material.duplicateOf;
    if (warnings.length) material.flags = [...(material.flags ?? []), ...warnings];
    if (trusted) {
      material.status = 'approved';
      await material.save();
      await Chunk.updateMany({ materialId: material._id }, { status: 'approved' });
    } else {
      material.status = 'pending_review';
      await material.save();
      await notifyModerators(
        { universityId: material.universityId, offeringId: material.offeringId },
        { type: 'review_needed', title: 'New upload to review', body: `${course.code}: "${material.title}"`, link: '/moderation' },
      );
    }
    return { materialId, method, chunks: inserted.length, status: material.status, duplicateOf: material.duplicateOf ? String(material.duplicateOf) : null, warnings };
  } catch (err) {
    material.status = 'failed';
    material.error = err instanceof Error ? err.message : String(err);
    await material.save();
    throw err;
  }
}
