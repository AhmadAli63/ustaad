import { generateText, Output } from 'ai';
import { z } from 'zod';
import { EXAM_TYPES } from '@ustaad/shared';
import { chatModel } from './provider.js';

const MAX_INPUT = 60_000;

export const classificationSchema = z.object({
  courseCodeGuess: z.string().nullable().describe('Course code printed on the paper, e.g. CSC336, or null'),
  examType: z.enum(EXAM_TYPES).nullable(),
  year: z.number().int().nullable(),
  term: z.string().nullable().describe('Fall / Spring / Summer if visible'),
  isPastPaper: z.boolean().describe('true if this is an exam/quiz paper with questions, false for notes/slides'),
  topics: z.array(z.string()).max(8).describe('Main syllabus topics covered, using the syllabus names when they fit'),
  summary: z.string().describe('One or two sentences describing the document'),
});
export type Classification = z.infer<typeof classificationSchema>;

export async function classifyDocument(text: string, ctx: { courseCode: string; courseTitle: string; syllabus: string[] }) {
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: classificationSchema }),
    system:
      'You classify university course documents. Be accurate; use null when a field is not visible in the document.',
    prompt:
      `Course selected by the uploader: ${ctx.courseCode} ${ctx.courseTitle}\n` +
      `Syllabus topics: ${ctx.syllabus.join('; ')}\n\n` +
      `DOCUMENT:\n${text.slice(0, MAX_INPUT)}`,
  });
  return output;
}

export const questionsSchema = z.object({
  questions: z.array(
    z.object({
      number: z.string().describe('Question number as printed, e.g. "3" or "2(b)"'),
      text: z.string().describe('Full question text, verbatim, including sub-parts'),
      marks: z.number().nullable(),
      topics: z.array(z.string()).max(3).describe('1-3 syllabus topics this question tests'),
    }),
  ),
});

export async function splitQuestions(text: string, syllabus: string[]) {
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: questionsSchema }),
    system:
      'Split an exam/quiz paper into its individual questions. Keep question text verbatim. Ignore headers, ' +
      'instructions and page numbers. Tag topics using the syllabus names exactly when one fits; otherwise a short topic name.',
    prompt: `Syllabus topics: ${syllabus.join('; ')}\n\nPAPER:\n${text.slice(0, MAX_INPUT)}`,
  });
  return output.questions;
}

const tagSchema = z.object({ chunks: z.array(z.object({ index: z.number().int(), topics: z.array(z.string()).max(3) })) });

/** Tag note chunks with syllabus topics in one call (max 40 chunks). */
export async function tagChunks(chunks: string[], syllabus: string[]): Promise<string[][]> {
  const slice = chunks.slice(0, 40);
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: tagSchema }),
    system: 'Tag each study-note chunk with 1-3 syllabus topics. Use the syllabus names exactly when they fit.',
    prompt:
      `Syllabus topics: ${syllabus.join('; ')}\n\n` +
      slice.map((c, i) => `[${i}]\n${c.slice(0, 1500)}`).join('\n\n'),
  });
  return chunks.map((_, i) => output.chunks.find((c) => c.index === i)?.topics ?? []);
}
