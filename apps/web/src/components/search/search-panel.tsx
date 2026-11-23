'use client';
import * as Dialog from '@radix-ui/react-dialog';
import { Bot, Copy, Search as SearchIcon, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { EXAM_TYPES, LABELS } from '@ustaad/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { ApiErrorView, EmptyState, LoadingBlock, NotConfigured } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';

import type { Offering } from '@/lib/types';
import { teacherName } from '@/lib/types';

export type Hit = {
  chunkId: string; materialId: string; materialTitle?: string; sourceLabel: string; text: string; snippet: string; terms: string[];
  kind: string; examType?: string; year?: number; marks?: number; topics: string[]; courseId: string; teacherId: string;
};
type SearchResponse = { query: string; applied: Record<string, unknown>; semantic: boolean; results: Hit[] };

export function Highlight({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return <>{text.split(re).map((p, i) => (i % 2 ? <mark key={i} className="rounded bg-amber/30 px-0.5 text-ink">{p}</mark> : p))}</>;
}

/** Search UI. With `offering` it is scoped to that course+teacher (course hub tab); otherwise global with filters. */
export function SearchPanel({ offering }: { offering?: { offeringId: string; courseId: string; teacherId: string } }) {
  const courses = useApi<{ items: Offering[] }>(offering ? null : '/me/courses');
  const [q, setQ] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [courseOffering, setCourseOffering] = useState('');
  const [kind, setKind] = useState('');
  const [examType, setExamType] = useState('');
  const [year, setYear] = useState('');
  const [similar, setSimilar] = useState<Hit | null>(null);

  const scope = offering ?? (() => {
    const o = courses.data?.items.find((x) => x._id === courseOffering);
    return o ? { offeringId: o._id, courseId: o.courseId._id, teacherId: o.teacherId._id } : undefined;
  })();
  const res = useApi<SearchResponse>(submitted ? '/search' : null, {
    q: submitted, courseId: scope?.courseId, teacherId: scope?.teacherId, kind, examType, year,
  });

  // map a hit to the student's offering for "Ask the tutor"
  const offeringFor = (h: Hit) =>
    offering?.offeringId ?? courses.data?.items.find((o) => o.courseId._id === h.courseId && o.teacherId._id === h.teacherId)?._id;

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={(e) => { e.preventDefault(); setSubmitted(q.trim()); }} className="flex gap-2" role="search">
        <div className="relative flex-1">
          <SearchIcon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} className="h-11 pl-9" placeholder={'Try “deadlock questions from finals” or “JWT vs cookies”'} />
        </div>
        <Button type="submit" className="h-11" disabled={!q.trim()}>Search</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {!offering && (
          <Select aria-label="Course" className="w-64" value={courseOffering} onChange={(e) => setCourseOffering(e.target.value)}>
            <option value="">All my courses</option>
            {courses.data?.items.map((o) => <option key={o._id} value={o._id}>{o.courseId.code} · {teacherName(o.teacherId)}</option>)}
          </Select>
        )}
        <Select aria-label="Type" className="w-48" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">Questions & notes</option>
          <option value="question">Questions</option>
          <option value="note">Notes</option>
        </Select>
        <Select aria-label="Exam" className="w-36" value={examType} onChange={(e) => setExamType(e.target.value)}>
          <option value="">Any exam</option>
          {EXAM_TYPES.map((t) => <option key={t} value={t}>{LABELS[t] ?? t}</option>)}
        </Select>
        <Input aria-label="Year" type="number" placeholder="Year" className="w-28" value={year} onChange={(e) => setYear(e.target.value)} />
      </div>

      {!submitted ? (
        <EmptyState icon={<SearchIcon className="size-6" />} title="Search your teachers’ papers and notes" body="AI search understands meaning, so “circular wait” finds deadlock questions too. Mention a teacher, “finals” or a year to filter." />
      ) : res.loading && !res.data ? <LoadingBlock label="Searching" /> : res.error ? <ApiErrorView error={res.error} retry={res.reload} /> : (
        <>
          {!res.data?.semantic && <NotConfigured message="Semantic search is off: add an embedding API key (EMBEDDING_PROVIDER + key) to .env. Showing keyword matches only." />}
          {!!Object.keys(res.data?.applied ?? {}).length && (
            <p className="text-xs text-muted">
              Understood: searching “{res.data!.query}” with {Object.entries(res.data!.applied).map(([k, v]) => `${k === 'teacherId' ? 'teacher' : k}: ${k === 'teacherId' ? 'from your query' : v}`).join(', ')}
            </p>
          )}
          {!res.data?.results.length ? <EmptyState title="No matches" body="Try different words, or remove a filter." /> : (
            <ul className="flex flex-col gap-3" aria-live="polite">
              {res.data.results.map((h) => {
                const off = offeringFor(h);
                return (
                  <li key={h.chunkId} className="rounded-xl border border-line bg-white p-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge>{h.sourceLabel}</Badge>
                      {h.marks && <Badge variant="outline">{h.marks} marks</Badge>}
                      {h.topics.slice(0, 3).map((t) => <Badge key={t} variant="muted">{t}</Badge>)}
                      {h.materialTitle && <span className="ml-auto text-xs text-muted">{h.materialTitle}</span>}
                    </div>
                    <p className="mt-2 text-sm leading-relaxed"><Highlight text={h.snippet} terms={h.terms} /></p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {h.kind === 'question' && <Button size="sm" variant="outline" onClick={() => setSimilar(h)}><Copy /> Similar questions</Button>}
                      {off && (
                        <Button size="sm" variant="ghost" asChild>
                          <Link href={`/courses/${off}?tab=tutor&chunk=${h.chunkId}`}><Bot /> Ask the tutor about this</Link>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <SimilarDrawer hit={similar} onClose={() => setSimilar(null)} />
    </div>
  );
}

type Similar = { summary: string; appearedYears: number[]; similar: { chunkId: string; sourceLabel: string; text: string; similarity: number; nearDuplicate: boolean }[] };

function SimilarDrawer({ hit, onClose }: { hit: Hit | null; onClose: () => void }) {
  const { data, loading, error } = useApi<Similar>(hit ? `/search/similar/${hit.chunkId}` : null);
  return (
    <Dialog.Root open={!!hit} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col gap-4 overflow-y-auto bg-paper p-6 shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="text-lg font-semibold text-navy">Similar questions</Dialog.Title>
              <Dialog.Description className="text-sm text-muted">{hit?.sourceLabel}</Dialog.Description>
            </div>
            <Dialog.Close asChild><Button size="icon" variant="ghost" aria-label="Close"><X /></Button></Dialog.Close>
          </div>
          {hit && <p className="rounded-lg bg-white p-3 text-sm">{hit.text}</p>}
          {loading ? <LoadingBlock /> : error ? <ApiErrorView error={error} /> : data && (
            <>
              <p className="rounded-lg bg-amber/15 p-3 text-sm font-medium text-navy">{data.summary}</p>
              {data.appearedYears.length > 0 && <p className="text-xs text-muted">Years: {data.appearedYears.join(', ')}</p>}
              <ul className="flex flex-col gap-2">
                {data.similar.map((s) => (
                  <li key={s.chunkId} className="rounded-lg border border-line bg-white p-3">
                    <div className="flex items-center gap-2">
                      <Badge>{s.sourceLabel}</Badge>
                      {s.nearDuplicate && <Badge variant="amber">near-duplicate</Badge>}
                      <span className="ml-auto text-xs text-muted">{Math.round(s.similarity * 100)}% similar</span>
                    </div>
                    <p className="mt-2 text-sm">{s.text}</p>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
