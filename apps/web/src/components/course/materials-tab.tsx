'use client';
import { Download, FileText, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EXAM_TYPES, LABELS, MATERIAL_KINDS } from '@ustaad/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { API_URL } from '@/lib/api';
import type { Material } from '@/lib/types';

export function MaterialsTab({ offeringId }: { offeringId: string }) {
  const [kind, setKind] = useState('');
  const [examType, setExamType] = useState('');
  const [year, setYear] = useState('');
  const { data, loading, error, reload } = useApi<{ items: Material[]; years: number[] }>(`/offerings/${offeringId}/materials`, { kind, examType, year });
  const [preview, setPreview] = useState<Material | null>(null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Select aria-label="Type" className="w-40" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All types</option>
          {MATERIAL_KINDS.map((k) => <option key={k} value={k}>{LABELS[k]}</option>)}
        </Select>
        <Select aria-label="Exam" className="w-40" value={examType} onChange={(e) => setExamType(e.target.value)}>
          <option value="">All exams</option>
          {EXAM_TYPES.map((k) => <option key={k} value={k}>{LABELS[k] ?? k}</option>)}
        </Select>
        <Select aria-label="Year" className="w-32" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">All years</option>
          {data?.years.map((y) => <option key={y} value={y}>{y}</option>)}
        </Select>
        <Button variant="outline" className="ml-auto" asChild>
          <Link href={`/upload?offeringId=${offeringId}`}><Upload /> Upload material</Link>
        </Button>
      </div>

      {loading && !data ? <LoadingBlock /> : error ? <ApiErrorView error={error} retry={reload} /> : !data?.items.length ? (
        <EmptyState title="No approved material yet" body="Be the first to upload a past paper or notes for this teacher. Moderators review uploads before they appear." />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <ul className="flex min-w-0 flex-col gap-2 lg:col-span-2">
            {data.items.map((m) => (
              <li key={m._id}>
                <button onClick={() => setPreview(m)} className={`w-full rounded-lg border bg-white p-3 text-left transition hover:border-brand ${preview?._id === m._id ? 'border-brand' : 'border-line'}`}>
                  <div className="flex items-center gap-2">
                    <FileText className="size-4 shrink-0 text-brand" aria-hidden />
                    <span className="truncate font-medium text-navy">{m.title}</span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    <Badge variant="muted">{LABELS[m.kind]}</Badge>
                    {m.examType && m.examType !== m.kind && <Badge variant="outline">{LABELS[m.examType] ?? m.examType}</Badge>}
                    {m.year && <Badge variant="outline">{m.year}</Badge>}
                    {m.sample && <Badge variant="amber">Sample (synthetic)</Badge>}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0 lg:col-span-3">
            {preview ? <MaterialPreview m={preview} /> : <EmptyState title="Select a file to preview" />}
          </div>
        </div>
      )}
    </div>
  );
}

export function MaterialPreview({ m }: { m: Material }) {
  const fileUrl = `${API_URL}/api/materials/${m._id}/file`;
  return (
    <div className="rounded-xl border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-navy">{m.title}</h3>
          {m.aiSummary && <p className="mt-1 text-sm text-muted">{m.aiSummary}</p>}
        </div>
        <Button size="sm" variant="outline" asChild>
          <a href={fileUrl} target="_blank" rel="noreferrer"><Download /> Open</a>
        </Button>
      </div>
      {!!m.topics?.length && (
        <div className="mt-3 flex flex-wrap gap-1">{m.topics.map((t) => <Badge key={t}>{t}</Badge>)}</div>
      )}
      <div className="mt-4 h-[28rem] overflow-hidden rounded-lg border border-line bg-paper">
        {m.mimeType.startsWith('text/') ? (
          <TextPreview url={fileUrl} />
        ) : m.mimeType === 'application/pdf' || m.mimeType.startsWith('image/') ? (
          <iframe title={m.title} src={fileUrl} className="size-full bg-white" />
        ) : (
          <div className="grid size-full place-items-center text-sm text-muted">Preview not available for this file type. Use “Open”.</div>
        )}
      </div>
    </div>
  );
}

function TextPreview({ url }: { url: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setText(null);
    fetch(url, { credentials: 'include' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => live && setText(t))
      .catch(() => live && setText('Could not load this file.'));
    return () => {
      live = false;
    };
  }, [url]);
  if (text === null) return <LoadingBlock />;
  return <pre className="size-full overflow-auto whitespace-pre-wrap bg-white p-4 font-sans text-sm leading-relaxed">{text}</pre>;
}
