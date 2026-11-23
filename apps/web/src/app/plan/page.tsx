'use client';
import { BookOpen, Check, PlayCircle, RefreshCw, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { sameDay, setSessionStatus, type Plan, type PlanSession } from '@/components/plan/today-sessions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api, API_URL } from '@/lib/api';
import { cn } from '@/lib/utils';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const STATUS_STYLE: Record<string, string> = {
  planned: 'border-line bg-white',
  done: 'border-success/40 bg-success/5',
  missed: 'border-danger/40 bg-danger/5',
  skipped: 'border-line bg-black/5 opacity-70',
};

export default function PlanPage() {
  return (
    <AppShell wide>
      <PlanView />
    </AppShell>
  );
}

function PlanView() {
  const { data, loading, error, reload } = useApi<{ plan: Plan | null }>('/plan/current');
  const [regenerating, setRegenerating] = useState(false);

  // the plan workflow is async (n8n or in-process): poll until the plan changes
  useEffect(() => {
    if (!regenerating) return;
    const before = data?.plan?.sessions.map((s) => s._id).join();
    let n = 0;
    const t = setInterval(async () => {
      n++;
      const fresh = await api<{ plan: Plan | null }>('/plan/current').catch(() => null);
      if ((fresh?.plan && fresh.plan.sessions.map((s) => s._id).join() !== before) || n > 15) {
        clearInterval(t);
        setRegenerating(false);
        void reload();
      }
    }, 2000);
    return () => clearInterval(t);
  }, [regenerating]); // eslint-disable-line react-hooks/exhaustive-deps

  async function regenerate() {
    setRegenerating(true);
    await api('/plan/regenerate', { method: 'POST' }).catch((e) => {
      toast.error((e as Error).message);
      setRegenerating(false);
    });
  }

  if (loading && !data) return <LoadingBlock />;
  if (error) return <ApiErrorView error={error} retry={reload} />;
  const plan = data?.plan;
  const weekStart = plan ? new Date(plan.weekStart) : (() => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; })();
  const days = DAYS.map((label, i) => { const d = new Date(weekStart); d.setDate(d.getDate() + i); return { label, date: d }; });
  const total = plan?.sessions.reduce((a, s) => a + s.minutes, 0) ?? 0;
  const done = plan?.sessions.filter((s) => s.status === 'done').reduce((a, s) => a + s.minutes, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Study plan"
        subtitle={plan ? `Week of ${weekStart.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · ${(done / 60).toFixed(1)} of ${(total / 60).toFixed(1)} h done · ${plan.reason === 'rebalance' ? 'rebalanced automatically' : `generated (${plan.reason.replace('_', ' ')})`}` : 'Built by AI from your goals, free hours and exam dates'}
        actions={<Button onClick={regenerate} disabled={regenerating}><RefreshCw className={cn(regenerating && 'animate-spin')} /> {regenerating ? 'Regenerating…' : plan ? 'Regenerate plan' : 'Create my plan'}</Button>}
      />
      {!plan ? (
        <EmptyState title="No plan for this week yet" body="We’ll split your weekly hours across your courses, weighting goals, upcoming exams and weak topics." />
      ) : (
        <div className="grid gap-3 md:grid-cols-7">
          {days.map((d) => {
            const list = plan.sessions.filter((s) => sameDay(new Date(s.day), d.date));
            const isToday = sameDay(d.date, new Date());
            return (
              <section key={d.label} aria-label={d.label} className={cn('flex min-h-32 flex-col gap-2 rounded-xl p-2', isToday ? 'bg-amber/10 ring-1 ring-amber' : 'bg-white/60')}>
                <h2 className="px-1 text-xs font-semibold text-muted">
                  {d.label} {d.date.getDate()} {isToday && <Badge variant="amber" className="ml-1">today</Badge>}
                </h2>
                {list.map((s) => <SessionCard key={s._id} s={s} onChange={reload} />)}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function SessionCard({ s, onChange }: { s: PlanSession; onChange: () => void }) {
  const mark = async (status: string) => {
    await setSessionStatus(s._id, status);
    onChange();
  };
  return (
    <article className={cn('rounded-lg border p-2.5 text-xs', STATUS_STYLE[s.status])}>
      <p className="font-medium text-muted">{s.course?.code} · {s.startTime} · {s.minutes}m</p>
      <p className="mt-0.5 text-sm font-semibold text-navy">{s.topic}</p>
      {s.reason && <p className="mt-1 text-muted">{s.reason}</p>}
      {(s.resources.length > 0 || s.materials.length > 0) && (
        <ul className="mt-1.5 flex flex-col gap-0.5">
          {s.resources.map((r) => (
            <li key={r._id}><a className="flex items-center gap-1 text-brand hover:underline" href={r.url} target="_blank" rel="noreferrer" onClick={() => void api(`/resources/${r._id}/start`, { method: 'POST' })}><PlayCircle className="size-3" aria-hidden /> {r.title}</a></li>
          ))}
          {s.materials.map((m) => (
            <li key={m._id}><a className="flex items-center gap-1 text-brand hover:underline" href={`${API_URL}/api/materials/${m._id}/file`} target="_blank" rel="noreferrer"><BookOpen className="size-3" aria-hidden /> {m.title}</a></li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex gap-1">
        {s.status === 'planned' || s.status === 'missed' ? (
          <>
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => mark('done')} aria-label={`Mark ${s.topic} done`}><Check /></Button>
            <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => mark('missed')} aria-label={`Mark ${s.topic} missed`}><X /></Button>
            <Link className="ml-auto self-center text-[11px] text-brand underline" href={`/courses/${s.offeringId}?tab=tutor&topic=${encodeURIComponent(s.topic)}`}>Study</Link>
          </>
        ) : (
          <Badge variant={s.status === 'done' ? 'success' : 'muted'}>{s.status}</Badge>
        )}
      </div>
    </article>
  );
}
