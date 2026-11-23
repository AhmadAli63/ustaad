'use client';
import { useChat } from '@ai-sdk/react';
import * as Dialog from '@radix-ui/react-dialog';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { Bot, Search, Send, Square, User, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/input';
import { ApiErrorView, LoadingBlock, NotConfigured } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { API_URL } from '@/lib/api';
import { cn } from '@/lib/utils';
import { TutorMarkdown, type CitationRef } from './markdown';
import { QuizWidget, type QuizData } from './quiz-widget';

type Meta = { citations?: CitationRef[] };
type Msg = UIMessage<Meta>;

const SUGGESTIONS: Record<string, string[]> = {
  explain: ['Explain this topic like I’m new to it', 'Give me a real-world example'],
  solve: ['Solve the hardest question from the last final', 'Walk me through a past-paper question step by step'],
  quiz: ['Quiz me on 5 MCQs', 'Give me 3 short-answer questions'],
  exam_prep: ['What should I revise first for the final?', 'Which topics come every year?'],
};

function parseError(e: Error | undefined) {
  if (!e) return null;
  try {
    const j = JSON.parse(e.message) as { error?: { code: string; message: string } };
    return j.error ?? { code: 'error', message: e.message };
  } catch {
    return { code: 'error', message: e.message };
  }
}

export function ChatView({ threadId, offeringId, mode, prefill }: { threadId: string; offeringId: string; mode: string; prefill?: string }) {
  const { data, loading, error } = useApi<{ messages: Msg[] }>(`/tutor/threads/${threadId}/messages`);
  if (loading && !data) return <LoadingBlock />;
  if (error) return <ApiErrorView error={error} />;
  return <Chat key={threadId} threadId={threadId} offeringId={offeringId} mode={mode} initial={data?.messages ?? []} prefill={prefill} />;
}

function Chat({ threadId, offeringId, mode, initial, prefill }: { threadId: string; offeringId: string; mode: string; initial: Msg[]; prefill?: string }) {
  const transport = useMemo(
    () =>
      new DefaultChatTransport<Msg>({
        api: `${API_URL}/api/tutor/threads/${threadId}/chat`,
        credentials: 'include',
        prepareSendMessagesRequest: ({ messages }) => ({ body: { message: messages[messages.length - 1] } }),
      }),
    [threadId],
  );
  const { messages, sendMessage, status, error, stop, clearError } = useChat<Msg>({ id: threadId, messages: initial, transport });
  const [input, setInput] = useState(prefill ?? '');
  const [cite, setCite] = useState<CitationRef | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const busy = status === 'submitted' || status === 'streaming';
  const err = parseError(error);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, status]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    clearError();
    void sendMessage({ text: text.trim() });
    setInput('');
  };

  return (
    <div className="flex h-[70vh] min-h-[480px] flex-col rounded-xl border border-line bg-white">
      <div className="flex-1 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Bot className="size-8 text-brand" aria-hidden />
            <p className="text-sm text-muted">Ask anything about this course. Answers cite your teacher’s papers and notes.</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS[mode]?.map((s) => (
                <Button key={s} size="sm" variant="outline" onClick={() => send(s)}>{s}</Button>
              ))}
            </div>
          </div>
        )}
        <ul className="flex flex-col gap-4">
          {messages.map((m) => (
            <li key={m.id} className={cn('flex gap-3', m.role === 'user' && 'flex-row-reverse')}>
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-full', m.role === 'user' ? 'bg-amber text-navy' : 'bg-navy text-white')} aria-hidden>
                {m.role === 'user' ? <User className="size-4" /> : <Bot className="size-4" />}
              </span>
              <div className={cn('max-w-[85%] rounded-2xl px-4 py-2', m.role === 'user' ? 'bg-brand text-white' : 'bg-paper')}>
                {m.parts.map((p, i) => {
                  if (p.type === 'text') {
                    return m.role === 'user' ? (
                      <p key={i} className="whitespace-pre-wrap text-sm">{p.text}</p>
                    ) : (
                      <TutorMarkdown key={i} text={p.text} citations={m.metadata?.citations ?? []} onCite={setCite} />
                    );
                  }
                  if (p.type === 'tool-searchMaterial') {
                    const q = (p as { input?: { query?: string } }).input?.query;
                    return (
                      <p key={i} className="my-1 flex items-center gap-1 text-xs text-muted">
                        <Search className="size-3" aria-hidden /> {p.state === 'output-available' ? 'Searched' : 'Searching'} your teacher’s material{q ? `: “${q}”` : ''}
                      </p>
                    );
                  }
                  if (p.type === 'tool-getTopicFrequency') {
                    return <p key={i} className="my-1 text-xs text-muted">📊 Checked past-paper topic frequency</p>;
                  }
                  if (p.type === 'tool-createQuiz') {
                    const out = (p as { output?: QuizData }).output;
                    if (p.state === 'output-available' && out) return <QuizWidget key={i} quiz={out} offeringId={offeringId} onSubmitted={send} />;
                    if (p.state === 'output-error') return <p key={i} className="text-xs text-danger">Could not create the quiz.</p>;
                    return <p key={i} className="my-1 text-xs text-muted">Writing a quiz in your teacher’s style…</p>;
                  }
                  return null;
                })}
                {m.role === 'assistant' && !!m.metadata?.citations?.length && (
                  <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2">
                    <span className="text-[11px] text-muted">Sources:</span>
                    {m.metadata.citations.map((c) => (
                      <button key={c.chunkId} type="button" onClick={() => setCite(c)} className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] text-brand hover:bg-brand/20">
                        {c.sourceLabel}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </li>
          ))}
          {status === 'submitted' && <li className="text-sm text-muted">Ustaad is thinking…</li>}
        </ul>
        <div ref={end} />
      </div>
      {err && (
        <div className="px-4 pb-2">
          {err.code === 'not_configured' ? <NotConfigured message={err.message} /> : <ApiErrorView error={err} />}
        </div>
      )}
      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <Textarea
          aria-label="Message"
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder="Ask in English or Roman Urdu… (Enter to send)"
          className="min-h-11 flex-1 resize-none"
        />
        {busy ? (
          <Button type="button" variant="outline" onClick={() => stop()} aria-label="Stop"><Square /></Button>
        ) : (
          <Button type="submit" disabled={!input.trim()} aria-label="Send"><Send /></Button>
        )}
      </form>
      <CitationDialog cite={cite} onClose={() => setCite(null)} />
    </div>
  );
}

function CitationDialog({ cite, onClose }: { cite: CitationRef | null; onClose: () => void }) {
  const { data, loading } = useApi<{ chunk: { text: string; sourceLabel: string; topics: string[]; marks?: number } }>(cite ? `/chunks/${cite.chunkId}` : null);
  return (
    <Dialog.Root open={!!cite} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[92vw] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-xl bg-white p-5 shadow-xl">
          <div className="flex items-start justify-between">
            <Dialog.Title className="font-semibold text-navy">{cite?.sourceLabel}</Dialog.Title>
            <Dialog.Close asChild><Button size="icon" variant="ghost" aria-label="Close"><X /></Button></Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">Source excerpt</Dialog.Description>
          {loading || !data ? <LoadingBlock /> : (
            <>
              <div className="mt-2 flex flex-wrap gap-1">
                {data.chunk.marks && <Badge variant="outline">{data.chunk.marks} marks</Badge>}
                {data.chunk.topics.map((t) => <Badge key={t} variant="muted">{t}</Badge>)}
              </div>
              <p className="mt-3 max-h-80 overflow-y-auto whitespace-pre-wrap text-sm">{data.chunk.text}</p>
              <a className="mt-3 inline-block text-sm text-brand underline" href={`${API_URL}/api/materials/${cite!.materialId}/file`} target="_blank" rel="noreferrer">Open the full material</a>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
