'use client';
import Link from 'next/link';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { CourseCard } from '@/components/course/course-card';
import { NotificationsCard } from '@/components/notifications';
import { Button } from '@/components/ui/button';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { useSession } from '@/lib/session';
import type { Offering } from '@/lib/types';
import { TodaySessions } from '@/components/plan/today-sessions';
import { WhatsappCard } from '@/components/whatsapp-card';

export default function DashboardPage() {
  return (
    <AppShell>
      <Dashboard />
    </AppShell>
  );
}

function Dashboard() {
  const { me } = useSession();
  const courses = useApi<{ items: Offering[] }>('/me/courses');
  return (
    <>
      <PageHeader
        title={`Assalam o Alaikum, ${me?.name.split(' ')[0] ?? ''}`}
        subtitle={me?.semester ? `Semester ${me.semester} · ${me.section ?? ''}` : undefined}
        actions={<Button variant="outline" asChild><Link href="/onboarding">Edit courses & goals</Link></Button>}
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <TodaySessions />
          <section>
            <h2 className="mb-3 font-semibold text-navy">My courses</h2>
            {courses.loading && !courses.data ? <LoadingBlock /> : courses.error ? <ApiErrorView error={courses.error} retry={courses.reload} /> : !courses.data?.items.length ? (
              <EmptyState title="No courses yet" body="Pick your courses to get started." action={<Button asChild><Link href="/onboarding">Choose courses</Link></Button>} />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">{courses.data.items.map((o) => <CourseCard key={o._id} o={o} />)}</div>
            )}
          </section>
        </div>
        <div className="flex flex-col gap-6">
          <WhatsappCard />
          <NotificationsCard />
        </div>
      </div>
    </>
  );
}
