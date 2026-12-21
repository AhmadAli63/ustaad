'use client';
import { MessageSquarePlus } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { TUTOR_MODES } from '@ustaad/shared';
import { Button } from '@/components/ui/button';
import { LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import { ChatView } from './chat-view';

type Thread = { _id: string; title: string; mode: string; updatedAt: string };
export const MODE_LABEL: Record<string, string> = { explain: 'Explain', solve: 'Solve', quiz: 'Quiz me', exam_prep: 'Exam prep' };

export function TutorTab({ offeringId, initialThreadId }: { offeringId: string; initialThreadId?: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const threads = useApi<{ items: Thread[] }>('/tutor/threads', { offeringId });
  const [active, setActive] = useState<string | null>(initialThreadId ?? params.get('thread'));
  const [mode, setMode] = useState(params.get('mode') ?? 'explain');
  const [prefill, setPrefill] = useState<string | undefined>();
  const chunkId = params.get('chunk');
  const topic = params.get('topic');

  // "Ask the tutor about this" / Exam Prep → start a fresh thread with the context prefilled
  useEffect(() => {
    if (!chunkId && !topic) return;
    let cancelled = false;
    (async () => {
      let text = topic ? `Explain "${topic}" using Sir's notes and past papers.` : '';
      if (chunkId) {
        const { chunk } = await api<{ chunk: { text: string; sourceLabel: string; kind: string } }>(`/chunks/${chunkId}`);
        text = chunk.kind === 'question'
          ? `Help me solve this question [${chunk.sourceLabel}]:\n${chunk.text}`
          : `Explain this part of the notes [${chunk.sourceLabel}]:\n${chunk.text}`;
      }
      const m = chunkId ? 'solve' : (params.get('mode') ?? 'explain');
      // StrictMode runs this effect twice: bail out before creating a thread if the first run was cleaned up
      await Promise.resolve();
      if (cancelled) return;
      const { thread } = await api<{ thread: Thread }>('/tutor/threads', { method: 'POST', body: { offeringId, mode: m } });
      if (cancelled) return;
      setMode(m);
      setPrefill(text);
      setActive(thread._id);
      void threads.reload();
      router.replace(`/courses/${offeringId}?tab=tutor&thread=${thread._id}`, { scroll: false });
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chunkId, topic]);

  async function newThread(m = mode) {
    const { thread } = await api<{ thread: Thread }>('/tutor/threads', { method: 'POST', body: { offeringId, mode: m } });
    setPrefill(undefined);
    setActive(thread._id);
    void threads.reload();
  }

  const current = threads.data?.items.find((t) => t._id === active);
  const activeMode = current?.mode ?? mode;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
      <aside className="flex flex-col gap-3">
        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-muted">Mode</legend>
          <div className="grid grid-cols-2 gap-1">
            {TUTOR_MODES.map((m) => (
              <button
                key={m}
                aria-pressed={activeMode === m}
                onClick={async () => {
                  setMode(m);
                  if (active) {
                    await api(`/tutor/threads/${active}`, { method: 'PATCH', body: { mode: m } });
                    void threads.reload();
                  }
                }}
                className={cn('rounded-lg border px-2 py-1.5 text-sm', activeMode === m ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:bg-paper')}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
        </fieldset>
        <Button variant="outline" onClick={() => newThread()}><MessageSquarePlus /> New chat</Button>
        <nav aria-label="Chats" className="flex flex-col gap-1">
          {threads.loading && !threads.data ? <LoadingBlock /> : threads.data?.items.map((t) => (
            <button key={t._id} onClick={() => { setPrefill(undefined); setActive(t._id); }} className={cn('rounded-lg px-3 py-2 text-left text-sm', t._id === active ? 'bg-brand/10 text-navy' : 'hover:bg-black/5')}>
              <span className="line-clamp-1 font-medium">{t.title}</span>
              <span className="text-xs text-muted">{MODE_LABEL[t.mode]} · {formatDate(t.updatedAt)}</span>
            </button>
          ))}
        </nav>
      </aside>
      <div className="lg:col-span-3">
        {active ? (
          <ChatView threadId={active} offeringId={offeringId} mode={activeMode} prefill={prefill} />
        ) : (
          <div className="flex h-[60vh] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-line bg-white/60 text-center">
            <p className="font-medium text-navy">Your AI tutor for this course</p>
            <p className="max-w-md text-sm text-muted">Pick a mode and start a chat. Answers come from your teacher’s own papers and notes, with clickable sources.</p>
            <Button onClick={() => newThread()}>Start a chat</Button>
          </div>
        )}
      </div>
    </div>
  );
}
