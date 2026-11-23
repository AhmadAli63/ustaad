'use client';
import { Bot, Video } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';

type Row = { topic: string; count: number; years: number[] };
const BAR = 'var(--color-chart)';

function TopicTooltip({ active, payload }: { active?: boolean; payload?: { payload: Row }[] }) {
  const r = payload?.[0]?.payload;
  if (!active || !r) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md">
      <p className="font-semibold text-ink">{r.topic}</p>
      <p className="text-muted">{r.count} question{r.count === 1 ? '' : 's'} · {r.years.length ? r.years.join(', ') : 'year unknown'}</p>
    </div>
  );
}

export function ExamPrepTab({ offeringId }: { offeringId: string }) {
  const { data, loading, error, reload } = useApi<{ items: Row[] }>(`/offerings/${offeringId}/topic-frequency`);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ApiErrorView error={error} retry={reload} />;
  const rows = (data?.items ?? []).slice(0, 12);
  if (!rows.length) return <EmptyState title="No past-paper questions yet" body="Once past papers for this teacher are approved, you’ll see which topics come up most." />;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-2">
        <CardHeader className="flex-row items-start justify-between gap-3">
          <div>
            <CardTitle>Most-tested topics</CardTitle>
            <CardDescription>Questions per topic in this teacher’s approved past papers and quizzes</CardDescription>
          </div>
          <div className="flex rounded-lg border border-line p-0.5 text-xs" role="group" aria-label="View">
            {(['chart', 'table'] as const).map((v) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)} className={`rounded-md px-2.5 py-1 ${view === v ? 'bg-navy text-white' : 'text-muted'}`}>
                {v === 'chart' ? 'Chart' : 'Table'}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          {view === 'chart' ? (
            <div style={{ height: Math.max(180, rows.length * 34 + 40) }} role="img" aria-label={`Bar chart of questions per topic. Top: ${rows[0]!.topic} with ${rows[0]!.count}.`}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }} barCategoryGap={6}>
                  <CartesianGrid horizontal={false} stroke="var(--color-line)" strokeDasharray="0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: 'var(--color-muted)' }} axisLine={false} tickLine={false} />
                  <YAxis
                    type="category"
                    dataKey="topic"
                    width={210}
                    tick={{ fontSize: 12, fill: 'var(--color-ink)' }}
                    tickFormatter={(t: string) => (t.length > 30 ? `${t.slice(0, 29)}…` : t)}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                  />
                  <Tooltip content={<TopicTooltip />} cursor={{ fill: 'rgba(20,33,61,0.05)' }} />
                  <Bar dataKey="count" fill={BAR} radius={[0, 4, 4, 0]} maxBarSize={20} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-muted"><tr><th className="py-1.5">Topic</th><th className="text-right">Questions</th><th className="pl-4">Years</th></tr></thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => <tr key={r.topic}><td className="py-1.5">{r.topic}</td><td className="text-right tabular-nums">{r.count}</td><td className="pl-4 text-muted">{r.years.join(', ')}</td></tr>)}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Suggested revision order</CardTitle>
          <CardDescription>Most frequent and most recent first</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="flex flex-col gap-3">
            {[...rows].sort((a, b) => b.count - a.count || Math.max(...b.years, 0) - Math.max(...a.years, 0)).slice(0, 6).map((r, i) => (
              <li key={r.topic} className="flex flex-col gap-1">
                <span className="text-sm"><span className="mr-2 font-semibold text-amber">{i + 1}</span>{r.topic}</span>
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" asChild><Link href={`/courses/${offeringId}?tab=tutor&mode=explain&topic=${encodeURIComponent(r.topic)}`}><Bot /> Tutor</Link></Button>
                  <Button size="sm" variant="ghost" asChild><Link href={`/courses/${offeringId}?tab=lesson&topic=${encodeURIComponent(r.topic)}`}><Video /> Lesson</Link></Button>
                </span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  );
}
