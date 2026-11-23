'use client';
import { BookOpen, Bot, GraduationCap, LineChart, PlayCircle, Search, Video } from 'lucide-react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { nextExam } from '@/components/course/course-card';
import { MaterialsTab } from '@/components/course/materials-tab';
import { TeacherTab } from '@/components/course/teacher-tab';
import { CourseTabs } from '@/components/course/extra-tabs';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiErrorView, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { teacherName, type CourseRef, type TeacherRef } from '@/lib/types';

export type Hub = {
  offering: { _id: string; section: string; semesterLabel: string; midtermDate?: string; finalDate?: string; quizDates?: string[]; teacherId: string; courseId: string };
  course: CourseRef & { description?: string; topics: string[] };
  teacher: TeacherRef;
  university: { name: string };
  avatarStatus: string;
  counts: Record<string, number>;
};

const TABS = [
  { id: 'materials', label: 'Materials', icon: BookOpen },
  { id: 'search', label: 'Search', icon: Search },
  { id: 'tutor', label: 'Tutor', icon: Bot },
  { id: 'lesson', label: 'Live Lesson', icon: Video },
  { id: 'resources', label: 'Resources', icon: PlayCircle },
  { id: 'exam', label: 'Exam Prep', icon: LineChart },
  { id: 'teacher', label: 'Teacher', icon: GraduationCap },
];

function Hub() {
  const { offeringId } = useParams<{ offeringId: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const tab = params.get('tab') ?? 'materials';
  const { data, error, loading, reload } = useApi<Hub>(`/offerings/${offeringId}`);

  if (loading && !data) return <LoadingBlock />;
  if (error || !data) return <ApiErrorView error={error} retry={reload} />;
  const exam = nextExam(data.offering);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4 rounded-xl bg-navy p-5 text-white">
        <div>
          <p className="text-sm text-white/70">{data.course.code} · {data.offering.section} · {data.offering.semesterLabel}</p>
          <h1 className="text-2xl font-semibold">{data.course.title}</h1>
          <p className="text-white/80">{teacherName(data.teacher)}</p>
        </div>
        {exam && (
          <div className="rounded-lg bg-white/10 px-4 py-3 text-center">
            <p className="text-3xl font-semibold text-amber">{exam.days}</p>
            <p className="text-xs text-white/70">days to {exam.label.toLowerCase()}</p>
          </div>
        )}
      </div>
      <Tabs value={tab} onValueChange={(v) => router.replace(`/courses/${offeringId}?tab=${v}`, { scroll: false })}>
        <TabsList>
          {TABS.map((t) => (
            <TabsTrigger key={t.id} value={t.id}>
              <t.icon className="size-4" aria-hidden /> {t.label}
              {t.id === 'lesson' && data.avatarStatus === 'ready' && <Badge variant="amber" className="ml-1">New</Badge>}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="materials"><MaterialsTab offeringId={offeringId} /></TabsContent>
        <CourseTabs hub={data} />
        <TabsContent value="teacher"><TeacherTab teacherId={data.teacher._id} /></TabsContent>
      </Tabs>
    </>
  );
}

export default function CourseHubPage() {
  return (
    <AppShell wide>
      <Suspense fallback={<LoadingBlock />}>
        <Hub />
      </Suspense>
    </AppShell>
  );
}
