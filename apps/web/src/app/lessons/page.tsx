'use client';
import Link from 'next/link';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { teacherName } from '@/lib/types';
import { formatDate } from '@/lib/utils';

type Row = {
  _id: string; topic: string; status: string; mode: string; minutes?: number; createdAt: string; quizResult?: { correct: number; total: number };
  teacherId: { name: string; title?: string }; offeringId: { courseId: { code: string; title: string } };
};

export default function LessonsPage() {
  const { data, loading, error, reload } = useApi<{ items: Row[]; minutesUsedToday: number; dailyMinutes: number }>('/lessons');
  return (
    <AppShell>
      <PageHeader title="My lessons" subtitle={data ? `${data.minutesUsedToday} of ${data.dailyMinutes} lesson minutes used today` : undefined} />
      {loading && !data ? <LoadingBlock /> : error ? <ApiErrorView error={error} retry={reload} /> : !data?.items.length ? (
        <EmptyState title="No lessons yet" body="Open a course and start a Live Lesson with your teacher’s AI avatar." action={<Link className="text-sm text-brand underline" href="/dashboard">Go to my courses</Link>} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-paper text-xs text-muted">
              <tr><th className="px-4 py-2">Topic</th><th>Course</th><th>Teacher</th><th>Date</th><th>Minutes</th><th>Quiz</th><th>Status</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.items.map((l) => (
                <tr key={l._id} className="hover:bg-paper/60">
                  <td className="px-4 py-2.5"><Link className="font-medium text-brand hover:underline" href={['starting', 'live'].includes(l.status) ? `/lesson/${l._id}` : `/lessons/${l._id}`}>{l.topic}</Link></td>
                  <td>{l.offeringId?.courseId?.code}</td>
                  <td>{teacherName(l.teacherId)}</td>
                  <td>{formatDate(l.createdAt)}</td>
                  <td className="tabular-nums">{l.minutes ?? '–'}</td>
                  <td className="tabular-nums">{l.quizResult ? `${l.quizResult.correct}/${l.quizResult.total}` : '–'}</td>
                  <td><Badge variant={l.status === 'ended' ? 'success' : l.status === 'failed' ? 'danger' : 'amber'}>{l.status === 'live' || l.status === 'starting' ? 'rejoin' : l.status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
