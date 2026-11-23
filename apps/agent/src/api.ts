import { log } from '@livekit/agents';
import { config } from './config.js';
import type { LessonContext } from './metadata.js';

const headers = { 'content-type': 'application/json', 'x-internal-key': config.INTERNAL_API_KEY };
const url = (p: string) => `${config.USTAAD_API_URL.replace(/\/$/, '')}/internal${p}`;

export async function fetchLessonContext(lessonId: string): Promise<LessonContext> {
  const res = await fetch(url(`/lessons/${lessonId}/context`), { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Lesson context failed (${res.status})`);
  return (await res.json()) as LessonContext;
}

export type LessonEvent =
  | { type: 'started'; payload: Record<string, never> }
  | { type: 'board'; payload: { title: string; points: string[] } }
  | { type: 'transcript'; payload: { entries: { role: 'teacher' | 'student'; text: string; at?: string }[] } }
  | { type: 'quiz'; payload: { correct: number; total: number; questions?: { q: string; answer: string }[] } }
  | { type: 'ended'; payload: { summary?: string; nextTopics?: string[]; reason?: string } };

/** Fire-and-log: lesson events must never crash the voice session. */
export async function postEvent(lessonId: string, ev: LessonEvent) {
  try {
    const res = await fetch(url(`/lessons/${lessonId}/events`), { method: 'POST', headers, body: JSON.stringify(ev), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) log().warn({ status: res.status, type: ev.type }, 'Lesson event rejected');
  } catch (err) {
    log().warn({ err, type: ev.type }, 'Lesson event failed');
  }
}

export async function searchMaterial(query: string, courseId: string, teacherId: string) {
  const res = await fetch(url('/search'), { method: 'POST', headers, body: JSON.stringify({ query, courseId, teacherId, limit: 4 }), signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return [];
  return ((await res.json()) as { chunks: { sourceLabel: string; text: string }[] }).chunks;
}
