'use client';
import { useParams } from 'next/navigation';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { TeacherProfile } from '@/components/course/teacher-tab';
import { ApiErrorView, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { teacherName } from '@/lib/types';

export default function TeacherPage() {
  const { id } = useParams<{ id: string }>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error, reload } = useApi<any>(`/teachers/${id}`);
  return (
    <AppShell>
      {error ? <ApiErrorView error={error} retry={reload} /> : !data ? <LoadingBlock /> : (
        <>
          <PageHeader title={teacherName(data.teacher)} subtitle="Teacher profile" />
          <TeacherProfile data={data} />
        </>
      )}
    </AppShell>
  );
}
