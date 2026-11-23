'use client';
import { ExternalLink, Plus, Star } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';

type Res = {
  _id: string; title: string; url: string; type: string; channel?: string; itemCount?: number; thumbnailUrl?: string; topics: string[];
  placeholder?: boolean; score: number; reason: string; myFeedback: { rating?: number; completed: boolean } | null;
};

export function ResourcesTab({ offeringId, courseId }: { offeringId: string; courseId: string }) {
  const { data, loading, error, reload } = useApi<{ items: Res[] }>(`/offerings/${offeringId}/resources`);
  const [adding, setAdding] = useState(false);
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ApiErrorView error={error} retry={reload} />;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className="flex flex-col gap-3 lg:col-span-2">
        <p className="text-sm text-muted">Ranked nightly by what helped past students: ratings, how many finished, and quiz improvement.</p>
        {!data?.items.length ? <EmptyState title="No resources yet" body="Suggest a playlist or article that helped you." /> : data.items.map((r, i) => <ResourceRow key={r._id} r={r} rank={i + 1} onChange={reload} />)}
      </div>
      <Card className="self-start">
        <CardHeader><CardTitle>Suggest a resource</CardTitle></CardHeader>
        <CardContent>
          {adding ? <AddResource courseId={courseId} onDone={() => { setAdding(false); void reload(); }} /> : <Button variant="outline" onClick={() => setAdding(true)}><Plus /> Add a link</Button>}
        </CardContent>
      </Card>
    </div>
  );
}

function ResourceRow({ r, rank, onChange }: { r: Res; rank: number; onChange: () => void }) {
  const [rating, setRating] = useState(r.myFeedback?.rating ?? 0);
  const send = async (patch: { rating?: number; completed?: boolean }) => {
    const next = { rating: patch.rating ?? (rating || 3), completed: patch.completed ?? r.myFeedback?.completed ?? false };
    await api(`/resources/${r._id}/feedback`, { method: 'POST', body: next });
    toast.success('Thanks! Rankings update nightly.');
    onChange();
  };
  return (
    <article className={cn('flex gap-3 rounded-xl border border-line bg-white p-3', r.placeholder && 'opacity-70')}>
      <span className="w-6 shrink-0 pt-1 text-center text-sm font-semibold text-amber">{rank}</span>
      {r.thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={r.thumbnailUrl} alt="" className="hidden h-16 w-28 shrink-0 rounded-md object-cover sm:block" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {r.url ? (
            <a href={r.url} target="_blank" rel="noreferrer" onClick={() => void api(`/resources/${r._id}/start`, { method: 'POST' })} className="flex items-center gap-1 font-medium text-navy hover:text-brand">
              {r.title} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : <span className="font-medium text-navy">{r.title}</span>}
          {r.placeholder && <Badge variant="muted">add link</Badge>}
        </div>
        <p className="text-xs text-muted">{[r.channel, r.itemCount ? `${r.itemCount} videos` : null, r.type.replace('_', ' ')].filter(Boolean).join(' · ')}</p>
        <p className="mt-1 text-xs font-medium text-ink">{r.reason}</p>
        <div className="mt-1 flex flex-wrap gap-1">{r.topics.map((t) => <Badge key={t} variant="outline">{t}</Badge>)}</div>
        {!r.placeholder && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span className="flex" role="radiogroup" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} role="radio" aria-checked={rating === n} aria-label={`${n} stars`} onClick={() => { setRating(n); void send({ rating: n }); }}>
                  <Star className={cn('size-4', n <= rating ? 'fill-amber text-amber' : 'text-muted')} />
                </button>
              ))}
            </span>
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={r.myFeedback?.completed ?? false} onChange={(e) => void send({ completed: e.target.checked })} /> I finished it
            </label>
          </div>
        )}
      </div>
    </article>
  );
}

function AddResource({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [topics, setTopics] = useState('');
  const [error, setError] = useState<unknown>(null);
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await api('/resources', { method: 'POST', body: { courseId, url, title, topics: topics.split(',').map((t) => t.trim()).filter(Boolean), type: /list=/.test(url) ? 'youtube_playlist' : /youtu/.test(url) ? 'youtube_video' : 'article' } });
          onDone();
        } catch (err) {
          setError(err);
        }
      }}
    >
      <Field label="Link" htmlFor="r-url"><Input id="r-url" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
      <Field label="Title" htmlFor="r-title"><Input id="r-title" required minLength={2} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Topics (comma separated)" htmlFor="r-topics"><Input id="r-topics" value={topics} onChange={(e) => setTopics(e.target.value)} /></Field>
      {!!error && <ApiErrorView error={error} />}
      <Button type="submit">Add</Button>
    </form>
  );
}
