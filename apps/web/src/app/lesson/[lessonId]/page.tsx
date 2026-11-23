'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { LessonSummary, type LessonDetail } from '@/components/lesson/lesson-summary';
import { LessonRoom } from '@/components/lesson/lesson-room';
import { ApiErrorView, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { teacherName } from '@/lib/types';


export default function LessonPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const { data, error, reload } = useApi<LessonDetail>(`/lessons/${lessonId}`);
  const [ended, setEnded] = useState(false);

  if (error) return <AppShell><ApiErrorView error={error} /></AppShell>;
  if (!data) return <AppShell><LoadingBlock /></AppShell>;
  const label = teacherName(data.teacher);
  const finished = ended || ['ended', 'failed'].includes(data.lesson.status);

  return (
    <AppShell wide>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-xl font-semibold text-navy">{data.course.code} · Live lesson with AI {label}</h1>
        <Link className="text-sm text-brand underline" href={`/courses/${data.lesson.offeringId}?tab=lesson`}>Back to course</Link>
      </div>
      {finished ? (
        <LessonSummary lessonId={lessonId} initial={data} />
      ) : (
        <LessonRoom
          lessonId={lessonId}
          teacherLabel={label}
          teacherPhoto={data.teacher.photoUrl}
          topic={data.lesson.topic}
          mode={data.lesson.mode}
          maxMinutes={data.lesson.maxMinutes}
          onEnded={() => {
            setEnded(true);
            void reload();
          }}
        />
      )}
    </AppShell>
  );
}

