'use client';
import { PlayCircle, Video } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ApiErrorView } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { teacherName } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { Hub } from '@/app/courses/[offeringId]/page';

export type StartedLesson = { serverUrl: string; participantToken: string; roomName: string; lessonId: string; mode: string; maxMinutes: number };

export function cacheLessonCredentials(l: StartedLesson) {
  try {
    sessionStorage.setItem(`ustaad.lesson.${l.lessonId}`, JSON.stringify({ ...l, at: Date.now() }));
  } catch {
    /* private mode */
  }
}

export function LiveLessonTab({ hub }: { hub: Hub }) {
  const params = useSearchParams();
  const router = useRouter();
  const { me } = useSession();
  const freq = useApi<{ items: { topic: string; count: number }[] }>(`/offerings/${hub.offering._id}/topic-frequency`);
  const usage = useApi<{ minutesUsedToday: number; dailyMinutes: number; maxMinutes: number }>('/lessons');
  const [topic, setTopic] = useState(params.get('topic') ?? '');
  const [minutes, setMinutes] = useState<3 | 5 | 10>(3);
  const lengths = ([3, 5, 10] as const).filter((m) => m <= (usage.data?.maxMinutes ?? 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const suggestions = [...new Set([...(freq.data?.items ?? []).slice(0, 5).map((f) => f.topic), ...hub.course.topics.slice(0, 6)])].slice(0, 9);
  const ready = hub.avatarStatus === 'ready';
  const left = usage.data ? Math.max(0, usage.data.dailyMinutes - usage.data.minutesUsedToday) : null;

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const l = await api<StartedLesson>('/lessons', { method: 'POST', body: { offeringId: hub.offering._id, topic: topic.trim(), minutes } });
      cacheLessonCredentials(l);
      router.push(`/lesson/${l.lessonId}`);
    } catch (e) {
      setError(e);
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 pt-6 text-center">
          <div className="relative">
            {hub.teacher.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={hub.teacher.photoUrl} alt={teacherName(hub.teacher)} className="h-40 w-28 rounded-xl object-cover" />
            ) : (
              <div className="grid h-40 w-28 place-items-center rounded-xl bg-brand/10 text-3xl font-semibold text-brand">{hub.teacher.name[0]}</div>
            )}
            <Video className="absolute -bottom-2 -right-2 size-7 rounded-full bg-amber p-1.5 text-navy" aria-hidden />
          </div>
          <div>
            <p className="font-semibold text-navy">AI {teacherName(hub.teacher)}</p>
            <p className="text-xs text-muted">Made with the teacher’s consent from one photo and a voice sample</p>
          </div>
          <Badge variant={ready ? 'success' : 'muted'}>{ready ? 'Avatar ready' : hub.avatarStatus === 'withdrawn' ? 'Withdrawn by teacher' : 'Avatar not set up'}</Badge>
          {left !== null && <p className="text-xs text-muted">{Math.floor(left)} lesson minutes left today</p>}
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>Start a live lesson</CardTitle>
          <CardDescription>
            Your teacher’s AI avatar teaches the topic from their own notes and past papers. Interrupt any time by speaking. Level: semester {me?.semester ?? '?'}.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <Field label="Topic" htmlFor="topic">
            <Input id="topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. REST APIs" maxLength={120} />
          </Field>
          <div className="flex flex-wrap gap-2" aria-label="Suggested topics">
            {suggestions.map((s) => (
              <button key={s} type="button" onClick={() => setTopic(s)} className={cn('rounded-full border px-3 py-1 text-xs', topic === s ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:bg-paper')}>
                {s}
              </button>
            ))}
          </div>
          <fieldset className="flex items-center gap-2">
            <legend className="sr-only">Length</legend>
            <span className="text-sm font-medium">Length</span>
            {lengths.map((m) => (
              <button key={m} type="button" aria-pressed={minutes === m} onClick={() => setMinutes(m)} className={cn('rounded-lg border px-3 py-1.5 text-sm', minutes === m ? 'border-brand bg-brand text-white' : 'border-line bg-white')}>
                {m} min
              </button>
            ))}
          </fieldset>
          {!!error && <ApiErrorView error={error} />}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="accent" size="lg" disabled={busy || topic.trim().length < 2} onClick={start}>
              <PlayCircle /> {busy ? 'Starting…' : 'Start lesson'}
            </Button>
            <Link href="/lessons" className="text-sm text-brand underline">My lessons</Link>
          </div>
          <p className="text-xs text-muted">Every lesson is labelled “AI-generated · not a recording of {teacherName(hub.teacher)}”. Needs a microphone; a text fallback is available.</p>
        </CardContent>
      </Card>
    </div>
  );
}
