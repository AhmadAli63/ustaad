'use client';
import { AlertTriangle, Check, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { LABELS } from '@ustaad/shared';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api, API_URL } from '@/lib/api';
import { teacherName } from '@/lib/types';
import { formatDate } from '@/lib/utils';

type QueueItem = {
  _id: string; title: string; kind: string; examType?: string; year?: number; status: string; createdAt: string;
  topics: string[]; aiSummary?: string; extractedTextPreview?: string; flags?: string[]; error?: string; chunkCount: number;
  aiClassification?: { courseCodeGuess?: string; examType?: string; year?: number; isPastPaper?: boolean };
  courseId: { code: string; title: string }; teacherId: { name: string; title?: string };
  uploadedBy: { name: string; email: string; reputation: number };
  duplicateOf?: { _id: string; title: string; year?: number };
};

export default function ModerationPage() {
  return (
    <AppShell roles={['moderator']}>
      <PageHeader title="Moderation queue" subtitle="Check the AI’s reading of each upload before it goes live." />
      <Queue />
    </AppShell>
  );
}

function Queue() {
  const { data, loading, error, reload } = useApi<{ items: QueueItem[] }>('/moderation/queue');
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ApiErrorView error={error} retry={reload} />;
  if (!data?.items.length) return <EmptyState title="Queue is empty" body="New uploads appear here after AI processing." />;
  return <div className="flex flex-col gap-4">{data.items.map((m) => <Item key={m._id} m={m} onDone={reload} />)}</div>;
}

function Item({ m, onDone }: { m: QueueItem; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (action: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await api(`/moderation/materials/${m._id}/${action}`, { method: 'POST', body: action === 'reject' ? { reason } : {} });
      toast.success(action === 'approve' ? 'Approved' : 'Rejected');
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const processing = m.status === 'processing' || m.status === 'uploaded';
  return (
    <Card>
      <CardContent className="grid gap-4 pt-5 md:grid-cols-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold text-navy">{m.title}</h3>
            <Badge variant={m.status === 'failed' ? 'danger' : processing ? 'default' : 'amber'}>{m.status.replace('_', ' ')}</Badge>
          </div>
          <p className="text-sm text-muted">
            {m.courseId.code} {m.courseId.title} · {teacherName(m.teacherId)} · {LABELS[m.kind]} {m.examType ? `· ${m.examType}` : ''} {m.year ?? ''}
          </p>
          <p className="text-xs text-muted">By {m.uploadedBy.name} (rep {m.uploadedBy.reputation}) · {formatDate(m.createdAt)}</p>
          {m.duplicateOf && (
            <p className="mt-2 flex items-center gap-1 rounded bg-amber/15 px-2 py-1 text-xs text-navy">
              <AlertTriangle className="size-3" aria-hidden /> Looks like a duplicate of “{m.duplicateOf.title}”
            </p>
          )}
          {m.flags?.map((f) => <p key={f} className="mt-1 rounded bg-amber/15 px-2 py-1 text-xs text-navy">⚑ {f}</p>)}
          {m.error && <p className="mt-2 text-xs text-danger">{m.error}</p>}
          {m.aiClassification && (
            <p className="mt-2 text-xs text-muted">
              AI thinks: {m.aiClassification.courseCodeGuess ?? '?'} · {m.aiClassification.examType ?? '?'} · {m.aiClassification.year ?? '?'}
            </p>
          )}
          {m.aiSummary && <p className="mt-2 text-sm">{m.aiSummary}</p>}
          <div className="mt-2 flex flex-wrap gap-1">{m.topics.map((t) => <Badge key={t}>{t}</Badge>)}</div>
          <p className="mt-2 text-xs text-muted">{m.chunkCount} chunks extracted · <a className="text-brand underline" href={`${API_URL}/api/materials/${m._id}/file`} target="_blank" rel="noreferrer">open file</a></p>
        </div>
        <div className="flex flex-col gap-3">
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-paper p-3 text-xs">{m.extractedTextPreview || 'No extracted text yet.'}</pre>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || processing} onClick={() => act('approve')}><Check /> Approve</Button>
            <Input aria-label="Reject reason" placeholder="Reason for rejecting" value={reason} onChange={(e) => setReason(e.target.value)} className="min-w-40 flex-1" />
            <Button variant="danger" disabled={busy || reason.trim().length < 3} onClick={() => act('reject')}><X /> Reject</Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
