'use client';
import { CheckCircle2, PlayCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorView, LoadingBlock } from '@/components/ui/states';
import { api } from '@/lib/api';
import { cacheLessonCredentials, type StartedLesson } from './live-lesson-tab';

export type LessonDetail = {
  lesson: {
    _id: string; topic: string; status: string; mode: string; maxMinutes: number; minutes?: number; summary?: string; nextTopics: string[];
    board: { title: string; points: string[] }[]; transcript: { role: string; text: string }[]; quiz?: { score: number }; quizResult?: { correct: number; total: number };
    offeringId: string; createdAt: string; endReason?: string;
  };
  teacher: { name: string; title?: string; photoUrl?: string };
  course: { code: string; title: string };
};


/** Polls briefly for the agent's summary, then shows summary, board, score and next-topic buttons. */
export function LessonSummary({ lessonId, initial }: { lessonId: string; initial: LessonDetail }) {
  const router = useRouter();
  const [d, setD] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    if (d.lesson.summary) return;
    let n = 0;
    const t = setInterval(async () => {
      n++;
      const fresh = await api<LessonDetail>(`/lessons/${lessonId}`).catch(() => null);
      if (fresh) setD(fresh);
      if (fresh?.lesson.summary || n > 8) clearInterval(t);
    }, 2000);
    return () => clearInterval(t);
  }, [lessonId, d.lesson.summary]);

  async function startNext(topic: string) {
    setBusy(topic);
    try {
      const l = await api<StartedLesson>('/lessons', { method: 'POST', body: { offeringId: d.lesson.offeringId, topic } });
      cacheLessonCredentials(l);
      router.push(`/lesson/${l.lessonId}`);
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  }

  const l = d.lesson;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle className="flex items-center gap-2"><CheckCircle2 className="size-5 text-success" aria-hidden /> Lesson complete: {l.topic}</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-4">
          {l.status === 'failed' ? <p className="text-sm text-danger">The teacher couldn’t join this lesson ({l.endReason ?? 'error'}). No minutes were used.</p> : null}
          {l.summary ? <p className="text-sm leading-relaxed">{l.summary}</p> : l.status !== 'failed' && <LoadingBlock label="Saving your summary" />}
          {!!l.board.length && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-navy">Board</h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {l.board.map((c, i) => (
                  <div key={i} className="rounded-lg border border-line p-3">
                    <p className="text-sm font-semibold">{c.title}</p>
                    <ul className="mt-1 list-disc pl-5 text-xs">{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader><CardTitle>Results</CardTitle></CardHeader>
          <CardContent className="text-sm">
            <p>Minutes: {l.minutes ?? '–'}</p>
            <p>Oral quiz: {l.quizResult ? `${l.quizResult.correct} / ${l.quizResult.total}` : 'not taken'}</p>
          </CardContent>
        </Card>
        {!!l.nextTopics.length && (
          <Card>
            <CardHeader><CardTitle>Next topics</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-2">
              {l.nextTopics.map((t) => (
                <Button key={t} variant="outline" disabled={!!busy} onClick={() => startNext(t)}><PlayCircle /> {busy === t ? 'Starting…' : t}</Button>
              ))}
              {!!error && <ApiErrorView error={error} />}
            </CardContent>
          </Card>
        )}
        <Button asChild variant="link"><Link href="/lessons">All my lessons</Link></Button>
      </div>
    </div>
  );
}
