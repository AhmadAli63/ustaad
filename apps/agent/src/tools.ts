import { llm } from '@livekit/agents';
import type { Room } from '@livekit/rtc-node';
import { z } from 'zod';
import { postEvent, searchMaterial } from './api.js';
import type { LessonContext } from './metadata.js';

export const BOARD_TOPIC = 'ustaad.board';
export const QUIZ_TOPIC = 'ustaad.quiz';
export const STATUS_TOPIC = 'ustaad.status';

export type LessonState = {
  ending: boolean;
  quizAsked: { q: string; answer: string }[];
  quizRecorded: boolean;
  endRequested?: (summary: string, nextTopics: string[]) => void;
};

const wordCap = (s: string, n = 12) => s.trim().split(/\s+/).slice(0, n).join(' ');

export async function sendToRoom(room: Room, topic: string, payload: unknown) {
  try {
    await room.localParticipant?.sendText(JSON.stringify(payload), { topic });
  } catch {
    /* participant may have left */
  }
}

export function buildTools(room: Room, lc: LessonContext, state: LessonState) {
  return {
    searchCourseMaterial: llm.tool({
      description: "Search this teacher's notes and past papers when the student asks something not covered in the preloaded material.",
      parameters: z.object({ query: z.string().describe('What to search for') }),
      execute: async ({ query }) => {
        const chunks = await searchMaterial(query, lc.courseId, lc.teacherId);
        if (!chunks.length) return 'Nothing in this teacher’s material. Answer briefly from general knowledge and say so.';
        return chunks.map((c) => `[${c.sourceLabel}] ${c.text.slice(0, 1200)}`).join('\n\n');
      },
    }),
    writeOnBoard: llm.tool({
      description: 'Show a title and up to 5 short key points on the student’s board. Call at the start of every lesson part.',
      parameters: z.object({
        title: z.string().describe('Short title for this part'),
        points: z.array(z.string()).min(1).max(5).describe('Key points, each at most 12 words'),
      }),
      execute: async ({ title, points }) => {
        const card = { title: wordCap(title, 10), points: points.slice(0, 5).map((p) => wordCap(p)), at: new Date().toISOString() };
        await sendToRoom(room, BOARD_TOPIC, card);
        void postEvent(lc.lessonId, { type: 'board', payload: { title: card.title, points: card.points } });
        return 'Board updated. Now explain it out loud.';
      },
    }),
    giveQuiz: llm.tool({
      description: 'Show 2-3 short oral quiz questions on screen. Then ask them one at a time out loud.',
      parameters: z.object({
        questions: z.array(z.object({ q: z.string(), answer: z.string() })).min(2).max(3),
      }),
      execute: async ({ questions }) => {
        state.quizAsked = questions;
        // answers stay server-side; the student only sees the questions
        await sendToRoom(room, QUIZ_TOPIC, { questions: questions.map((q, i) => ({ n: i + 1, q: q.q })) });
        return 'Quiz shown. Ask question 1 now and wait for the answer. After all questions, call recordQuizResult.';
      },
    }),
    recordQuizResult: llm.tool({
      description: 'Record how many oral quiz questions the student answered correctly.',
      parameters: z.object({ correct: z.number().int().min(0), total: z.number().int().min(1).max(3) }),
      execute: async ({ correct, total }) => {
        state.quizRecorded = true;
        await sendToRoom(room, QUIZ_TOPIC, { result: { correct: Math.min(correct, total), total } });
        void postEvent(lc.lessonId, { type: 'quiz', payload: { correct: Math.min(correct, total), total, questions: state.quizAsked } });
        return 'Recorded. Now summarise and end the lesson.';
      },
    }),
    endLesson: llm.tool({
      description: 'Finish the lesson after the summary. Saves the summary and next topics, then you say a one-sentence goodbye.',
      parameters: z.object({
        summary: z.string().describe('Three-sentence summary of what was covered'),
        nextTopics: z.array(z.string()).max(3).describe('Two suggested next topics'),
      }),
      execute: async ({ summary, nextTopics }) => {
        state.ending = true;
        state.endRequested?.(summary, nextTopics);
        return 'Saved. Say one short, warm goodbye sentence now. Do not continue teaching.';
      },
    }),
  };
}
