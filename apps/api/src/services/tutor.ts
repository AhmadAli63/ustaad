import { convertToModelMessages, generateText, isStepCount, Output, streamText, tool, type ToolSet, type UIMessage } from 'ai';
import type { Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import type { TutorMode } from '@ustaad/shared';
import { chatModel } from '../ai/provider.js';
import { tutorSystemPrompt } from '../ai/prompts/tutor.js';
import { env } from '../config/env.js';
import { tooMany } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { ChatMessage, ChatThread, Chunk, Course, Teacher, University, type UserDoc } from '../models/index.js';
import { getOffering } from './access.js';
import { hybridSearch, topicFrequency } from './search.js';

export type Citation = { chunkId: string; sourceLabel: string; materialId: string };
export type TutorMetadata = { citations?: Citation[] };
export type TutorUIMessage = UIMessage<TutorMetadata>;

export const quizSchema = z.object({
  topic: z.string(),
  questions: z
    .array(
      z.object({
        q: z.string(),
        options: z.array(z.string()).nullable().describe('4 options for MCQ, null for short-answer'),
        answer: z.string().describe('Correct option text (MCQ) or a model answer (short)'),
        explanation: z.string(),
      }),
    )
    .min(1)
    .max(10),
});
export type Quiz = z.infer<typeof quizSchema>;

export async function assertTutorQuota(userId: Types.ObjectId) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const used = await ChatMessage.countDocuments({ userId, role: 'user', createdAt: { $gte: start } });
  if (used >= env.TUTOR_DAILY_MESSAGES) {
    throw tooMany(`You've used all ${env.TUTOR_DAILY_MESSAGES} tutor messages for today. Take a break and come back tomorrow! 🌙`);
  }
  return env.TUTOR_DAILY_MESSAGES - used;
}

export async function generateQuiz(opts: { courseId: string; teacherId: string; courseTitle: string; topic: string; count: number; style: 'mcq' | 'short'; context?: string }) {
  const samples = await Chunk.find({
    courseId: opts.courseId,
    teacherId: opts.teacherId,
    status: 'approved',
    kind: 'question',
    examType: 'quiz',
  })
    .limit(3)
    .lean();
  const { output } = await generateText({
    model: chatModel(),
    output: Output.object({ schema: quizSchema }),
    system:
      'You write short university quizzes. Match the style, difficulty and phrasing of the teacher’s past quiz questions shown as examples. ' +
      'Questions must be answerable from the course; no trick questions.',
    prompt:
      `Course: ${opts.courseTitle}\nTopic: ${opts.topic}\nNumber of questions: ${opts.count}\nStyle: ${opts.style === 'mcq' ? 'multiple choice (4 options)' : 'short answer'}\n\n` +
      (samples.length ? `TEACHER'S PAST QUIZ QUESTIONS (style examples):\n${samples.map((s) => `- ${s.text}`).join('\n')}\n\n` : '') +
      (opts.context ? `RELEVANT MATERIAL:\n${opts.context}` : ''),
  });
  return { ...output, questions: output.questions.slice(0, opts.count) };
}

function toUIMessage(m: { _id: unknown; role: string; parts?: unknown; content: string; citations?: Citation[] }): TutorUIMessage {
  return {
    id: String(m._id),
    role: m.role as 'user' | 'assistant',
    parts: (Array.isArray(m.parts) && m.parts.length ? m.parts : [{ type: 'text', text: m.content }]) as TutorUIMessage['parts'],
    metadata: { citations: (m.citations ?? []).map((c) => ({ chunkId: String(c.chunkId), sourceLabel: c.sourceLabel, materialId: String(c.materialId) })) },
  };
}

export async function threadMessages(threadId: string): Promise<TutorUIMessage[]> {
  const rows = await ChatMessage.find({ threadId }).sort({ createdAt: 1, _id: 1 }).lean();
  return rows.map((r) => toUIMessage(r as never));
}

const textOf = (m: TutorUIMessage) =>
  m.parts
    .filter((p): p is { type: 'text'; text: string } => p.type === 'text')
    .map((p) => p.text)
    .join('\n');

type TutorChannel = 'web' | 'whatsapp';

/**
 * Everything one tutor turn needs, shared by the streaming web chat and the WhatsApp reply: saves the student's
 * message, builds the grounded system prompt and tools, and returns a `saveReply` that persists the answer.
 */
async function prepareTutorTurn(opts: { user: UserDoc; threadId: string; message: TutorUIMessage; channel: TutorChannel }) {
  const thread = await ChatThread.findById(opts.threadId).lean();
  if (!thread) throw new Error('Thread not found');
  const offering = await getOffering(thread.offeringId);
  const [course, teacher, university] = await Promise.all([
    Course.findById(offering.courseId).lean(),
    Teacher.findById(offering.teacherId).lean(),
    University.findById(offering.universityId).select('name').lean(),
  ]);
  const courseId = String(offering.courseId);
  const teacherId = String(offering.teacherId);

  const history = await threadMessages(opts.threadId);
  // WhatsApp threads can run for weeks: send the model only the recent turns.
  const recent = opts.channel === 'whatsapp' ? history.slice(-12) : history;
  const userText = textOf(opts.message).slice(0, 4000);
  const saved = await ChatMessage.create({
    threadId: thread._id,
    userId: opts.user._id,
    role: 'user',
    content: userText,
    parts: [{ type: 'text', text: userText }],
  });
  if (history.length === 0) {
    await ChatThread.updateOne({ _id: thread._id }, { title: userText.slice(0, 60) || 'New chat' });
  }
  const userMsg: TutorUIMessage = { id: String(saved._id), role: 'user', parts: [{ type: 'text', text: userText }] };
  const all = [...recent, userMsg];

  const retrieved = new Map<string, Citation>();
  const searchMaterial = tool({
    description: "Search this teacher's approved past papers, quizzes and notes for this course. Returns chunks with sourceLabel to cite.",
    inputSchema: z.object({
      query: z.string().describe('What to look for'),
      kind: z.enum(['question', 'note']).optional(),
      examType: z.enum(['midterm', 'final', 'quiz', 'assignment', 'sessional']).optional(),
      year: z.number().int().optional(),
    }),
    execute: async ({ query, kind, examType, year }) => {
      const r = await hybridSearch(query, { courseId, teacherId, kind, examType, year }, 6, { parse: false });
      for (const c of r.results) retrieved.set(c.sourceLabel, { chunkId: c.chunkId, sourceLabel: c.sourceLabel, materialId: c.materialId });
      if (!r.results.length) return { results: [], note: 'No matching material from this teacher.' };
      return {
        results: r.results.map((c) => ({ sourceLabel: c.sourceLabel, text: c.text.slice(0, 1500), marks: c.marks ?? null, topics: c.topics })),
      };
    },
  });
  const getTopicFrequency = tool({
    description: "How often each topic appeared in this teacher's past papers, with years.",
    inputSchema: z.object({}),
    execute: async () => ({ topics: await topicFrequency(courseId, teacherId, 15) }),
  });
  const createQuiz = tool({
    description: "Create a short quiz in the style of this teacher's past quizzes. The UI renders it interactively.",
    inputSchema: z.object({
      topic: z.string(),
      count: z.number().int().min(2).max(10).default(5),
      style: z.enum(['mcq', 'short']).default('mcq'),
    }),
    execute: async ({ topic, count, style }) => {
      const ctx = await hybridSearch(topic, { courseId, teacherId }, 4, { parse: false }).catch(() => null);
      return generateQuiz({
        courseId,
        teacherId,
        courseTitle: course!.title,
        topic,
        count,
        style,
        context: ctx?.results.map((c) => `[${c.sourceLabel}] ${c.text.slice(0, 600)}`).join('\n'),
      });
    },
  });
  // WhatsApp has no quiz widget: there the model writes the questions itself (see the prompt's WhatsApp rules).
  const tools: ToolSet =
    opts.channel === 'whatsapp' ? { searchMaterial, getTopicFrequency } : { searchMaterial, getTopicFrequency, createQuiz };

  const system = tutorSystemPrompt(
    {
      course: { code: course!.code, title: course!.title },
      teacher: { title: teacher?.title, name: teacher?.name ?? 'the teacher' },
      university: university?.name ?? 'the university',
      language: (opts.user.profile?.language as 'en' | 'roman_ur') ?? 'en',
      studentName: opts.user.name,
      semester: opts.user.semester,
      channel: opts.channel,
    },
    thread.mode as TutorMode,
  );

  const citationsFor = (text: string) => [...retrieved.values()].filter((c) => text.includes(`[${c.sourceLabel}]`));

  async function saveReply(text: string, parts: unknown) {
    const cited = citationsFor(text);
    await ChatMessage.create({
      threadId: thread!._id,
      userId: opts.user._id,
      role: 'assistant',
      content: text,
      parts,
      citations: (cited.length ? cited : [...retrieved.values()]).map((c) => ({
        chunkId: new Types.ObjectId(c.chunkId),
        sourceLabel: c.sourceLabel,
        materialId: new Types.ObjectId(c.materialId),
      })),
    });
    await ChatThread.updateOne({ _id: thread!._id }, { $set: { updatedAt: new Date() } });
  }

  return { system, tools, all, retrieved, citationsFor, saveReply };
}

/** Streams the tutor's reply to `res` in the AI SDK UI-message format and persists both messages with citations. */
export async function streamTutorReply(opts: { user: UserDoc; threadId: string; message: TutorUIMessage; res: Response }) {
  const turn = await prepareTutorTurn({ ...opts, channel: 'web' });

  const result = streamText({
    model: chatModel(),
    system: turn.system,
    messages: await convertToModelMessages(turn.all, { tools: turn.tools, ignoreIncompleteToolCalls: true }),
    tools: turn.tools,
    stopWhen: isStepCount(5),
    onError: ({ error }) => logger.error({ err: error }, 'Tutor stream error'),
  });

  result.pipeUIMessageStreamToResponse(opts.res, {
    originalMessages: turn.all,
    messageMetadata: ({ part }) => (part.type === 'finish' ? { citations: [...turn.retrieved.values()] } : undefined),
    onEnd: async ({ messages }) => {
      const reply = messages[messages.length - 1];
      if (!reply || reply.role !== 'assistant') return;
      try {
        await turn.saveReply(textOf(reply), reply.parts);
      } catch (err) {
        logger.error({ err }, 'Failed to save tutor reply');
      }
    },
  });
}

/** One complete (non-streamed) tutor answer, for WhatsApp. Persists both messages like the web chat. */
export async function generateTutorReply(opts: { user: UserDoc; threadId: string; text: string }) {
  const message: TutorUIMessage = { id: 'whatsapp', role: 'user', parts: [{ type: 'text', text: opts.text }] };
  const turn = await prepareTutorTurn({ user: opts.user, threadId: opts.threadId, message, channel: 'whatsapp' });
  const result = await generateText({
    model: chatModel(),
    system: turn.system,
    messages: await convertToModelMessages(turn.all, { tools: turn.tools, ignoreIncompleteToolCalls: true }),
    tools: turn.tools,
    stopWhen: isStepCount(5),
  });
  const text = result.text.trim();
  await turn.saveReply(text, [{ type: 'text', text }]);
  return { text, citations: turn.citationsFor(text) };
}
