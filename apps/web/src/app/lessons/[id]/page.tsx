'use client';
import { useParams } from 'next/navigation';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { LessonSummary, type LessonDetail } from '@/components/lesson/lesson-summary';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorView, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { teacherName } from '@/lib/types';
import { cn, formatDate } from '@/lib/utils';

export default function LessonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useApi<LessonDetail>(`/lessons/${id}`);
  return (
    <AppShell wide>
      {error ? <ApiErrorView error={error} /> : !data ? <LoadingBlock /> : (
        <>
          <PageHeader title={data.lesson.topic} subtitle={`${data.course.code} · AI ${teacherName(data.teacher)} · ${formatDate(data.lesson.createdAt)}`} />
          <LessonSummary lessonId={id} initial={data} />
          <Card className="mt-4">
            <CardHeader><CardTitle>Transcript</CardTitle></CardHeader>
            <CardContent>
              {!data.lesson.transcript.length ? <p className="text-sm text-muted">No transcript saved.</p> : (
                <ul className="flex flex-col gap-2 text-sm">
                  {data.lesson.transcript.map((t, i) => (
                    <li key={i} className={cn('rounded-lg px-3 py-2', t.role === 'student' ? 'ml-10 bg-brand/10' : 'mr-10 bg-paper')}>
                      <span className="block text-[11px] font-medium text-muted">{t.role === 'student' ? 'You' : `AI ${teacherName(data.teacher)}`}</span>
                      {t.text}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </AppShell>
  );
}
