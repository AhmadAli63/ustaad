'use client';
import { UploadCloud } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { EXAM_TYPES, LABELS, MATERIAL_KINDS } from '@ustaad/shared';
import { AppShell, PageHeader } from '@/components/layout/app-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field, Input, Select } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { teacherName, type Offering } from '@/lib/types';
import { cn, formatDate } from '@/lib/utils';

type Upload = { _id: string; title: string; kind: string; status: string; rejectReason?: string; error?: string; createdAt: string; courseId?: { code: string } };
const STATUS: Record<string, { label: string; variant: 'muted' | 'amber' | 'success' | 'danger' | 'default' }> = {
  uploaded: { label: 'Queued', variant: 'muted' },
  processing: { label: 'AI processing…', variant: 'default' },
  pending_review: { label: 'Awaiting moderator', variant: 'amber' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  failed: { label: 'Processing failed', variant: 'danger' },
};
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.docx,.pptx,.txt,.md';

function UploadForm() {
  const params = useSearchParams();
  const courses = useApi<{ items: Offering[] }>('/me/courses');
  const uploads = useApi<{ items: Upload[] }>('/me/uploads');
  const [offeringId, setOfferingId] = useState(params.get('offeringId') ?? '');
  const [kind, setKind] = useState('past_paper');
  const [examType, setExamType] = useState('midterm');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const input = useRef<HTMLInputElement>(null);

  // poll while anything is still processing
  const pending = uploads.data?.items.some((u) => u.status === 'uploaded' || u.status === 'processing');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void uploads.reload(), 3000);
    return () => clearInterval(t);
  }, [pending, uploads]);

  useEffect(() => {
    if (!title && file) setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  }, [file, title]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.set('file', file);
    fd.set('offeringId', offeringId);
    fd.set('kind', kind);
    if (kind === 'past_paper') fd.set('examType', examType);
    if (year) fd.set('year', year);
    fd.set('title', title);
    setBusy(true);
    setError(null);
    try {
      await api('/materials', { method: 'POST', body: fd });
      toast.success('Uploaded! AI is reading it now.');
      setFile(null);
      setTitle('');
      void uploads.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader><CardTitle>New upload</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}
              className={cn('flex flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center', drag ? 'border-brand bg-brand/5' : 'border-line')}
            >
              <UploadCloud className="size-8 text-brand" aria-hidden />
              <p className="text-sm">{file ? <strong>{file.name}</strong> : 'Drag a file here, or'}</p>
              <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}>Choose file</Button>
              <input ref={input} type="file" accept={ACCEPT} className="sr-only" aria-label="File" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <p className="text-xs text-muted">PDF, photo (JPG/PNG/HEIC), DOCX, PPTX, TXT or MD · max 25 MB. Photographed papers are read with AI OCR.</p>
            </div>
            <Field label="Course & teacher" htmlFor="off">
              <Select id="off" required value={offeringId} onChange={(e) => setOfferingId(e.target.value)}>
                <option value="">Choose…</option>
                {courses.data?.items.map((o) => <option key={o._id} value={o._id}>{o.courseId.code} {o.courseId.title} · {teacherName(o.teacherId)}</option>)}
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Type" htmlFor="kind">
                <Select id="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                  {MATERIAL_KINDS.map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}
                </Select>
              </Field>
              {kind === 'past_paper' && (
                <Field label="Exam" htmlFor="exam">
                  <Select id="exam" value={examType} onChange={(e) => setExamType(e.target.value)}>
                    {EXAM_TYPES.map((k) => <option key={k} value={k}>{LABELS[k] ?? k}</option>)}
                  </Select>
                </Field>
              )}
              <Field label="Year" htmlFor="year">
                <Input id="year" type="number" min={1990} max={2100} value={year} onChange={(e) => setYear(e.target.value)} />
              </Field>
            </div>
            <Field label="Title" htmlFor="title">
              <Input id="title" required minLength={2} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Midterm Fall 2024" />
            </Field>
            {!!error && <ApiErrorView error={error} />}
            <Button type="submit" disabled={busy || !file || !offeringId}>{busy ? 'Uploading…' : 'Upload'}</Button>
          </form>
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader><CardTitle>My uploads</CardTitle></CardHeader>
        <CardContent>
          {uploads.loading && !uploads.data ? <LoadingBlock /> : !uploads.data?.items.length ? <EmptyState title="Nothing uploaded yet" /> : (
            <ul className="flex flex-col divide-y divide-line">
              {uploads.data.items.map((u) => (
                <li key={u._id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium">{u.title}</span>
                    <Badge variant={STATUS[u.status]?.variant}>{STATUS[u.status]?.label ?? u.status}</Badge>
                  </div>
                  <p className="text-xs text-muted">{u.courseId?.code} · {LABELS[u.kind]} · {formatDate(u.createdAt)}</p>
                  {(u.rejectReason || u.error) && <p className="text-xs text-danger">{u.rejectReason ?? u.error}</p>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function UploadPage() {
  return (
    <AppShell>
      <PageHeader title="Upload material" subtitle="Share past papers, notes and quizzes. You earn +10 reputation when a moderator approves it." />
      <Suspense fallback={<LoadingBlock />}><UploadForm /></Suspense>
    </AppShell>
  );
}
