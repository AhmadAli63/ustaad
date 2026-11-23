'use client';
import { Check, SkipForward } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';

export type PlanSession = {
  _id: string; topic: string; day: string; startTime?: string; minutes: number; status: string; reason?: string; offeringId: string;
  course: { code: string; title: string } | null; resources: { _id: string; title: string; url: string }[]; materials: { _id: string; title: string }[];
};
export type Plan = { _id: string; weekStart: string; reason: string; sessions: PlanSession[] };

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export async function setSessionStatus(id: string, status: string) {
  await api(`/plan/sessions/${id}`, { method: 'PATCH', body: { status } });
}

export function TodaySessions() {
  const { data, loading, reload } = useApi<{ plan: Plan | null }>('/plan/current');
  if (loading && !data) return <Card><CardContent className="pt-5"><LoadingBlock /></CardContent></Card>;
  const today = (data?.plan?.sessions ?? []).filter((s) => sameDay(new Date(s.day), new Date()));
  const done = (data?.plan?.sessions ?? []).filter((s) => s.status === 'done').length;
  const total = data?.plan?.sessions.length ?? 0;
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Today’s study sessions</CardTitle>
        <Link href="/plan" className="text-sm text-brand underline">Week plan {total ? `(${done}/${total} done)` : ''}</Link>
      </CardHeader>
      <CardContent>
        {!data?.plan ? (
          <p className="text-sm text-muted">No plan yet. <Link className="text-brand underline" href="/plan">Create your study plan</Link>.</p>
        ) : !today.length ? (
          <p className="text-sm text-muted">Nothing planned for today. Enjoy the break, or get ahead from your week plan.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {today.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <p className="text-sm font-medium">{s.topic}</p>
                  <p className="text-xs text-muted">{s.course?.code} · {s.startTime} · {s.minutes} min</p>
                </div>
                {s.status === 'planned' ? (
                  <span className="flex gap-1">
                    <Button size="sm" onClick={async () => { await setSessionStatus(s._id, 'done'); void reload(); }}><Check /> Done</Button>
                    <Button size="sm" variant="ghost" onClick={async () => { await setSessionStatus(s._id, 'skipped'); void reload(); }}><SkipForward /> Skip</Button>
                  </span>
                ) : (
                  <Badge variant={s.status === 'done' ? 'success' : 'muted'}>{s.status}</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
