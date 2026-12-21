'use client';
import {
  RoomAudioRenderer,
  SessionProvider,
  StartAudio,
  VideoTrack,
  useAgent,
  useSession,
  useSessionMessages,
  useTextStream,
  useTrackVolume,
} from '@livekit/components-react';
import { TokenSource } from 'livekit-client';
import { Mic, MicOff, PhoneOff, Send, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ApiErrorView, ErrorState } from '@/components/ui/states';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { StartedLesson } from './live-lesson-tab';

type BoardCard = { title: string; points: string[]; at: string };
type QuizMsg = { questions?: { n: number; q: string }[]; result?: { correct: number; total: number } };

async function credentials(lessonId: string): Promise<StartedLesson> {
  try {
    const raw = sessionStorage.getItem(`ustaad.lesson.${lessonId}`);
    if (raw) {
      const c = JSON.parse(raw) as StartedLesson & { at: number };
      sessionStorage.removeItem(`ustaad.lesson.${lessonId}`); // single use; reconnects fetch a fresh token
      if (Date.now() - c.at < 20 * 60_000) return c;
    }
  } catch {
    /* ignore */
  }
  return api<StartedLesson>(`/lessons/${lessonId}/token`, { method: 'POST' });
}

export function LessonRoom(props: { lessonId: string; teacherLabel: string; teacherPhoto?: string; topic: string; mode: string; maxMinutes: number; onEnded: () => void }) {
  // Custom token source: our Express API owns tokens (no Next.js token route)
  const tokenSource = useMemo(
    () => TokenSource.custom(async () => {
      const c = await credentials(props.lessonId);
      return { serverUrl: c.serverUrl, participantToken: c.participantToken };
    }),
    [props.lessonId],
  );
  const session = useSession(tokenSource, { agentConnectTimeoutMilliseconds: 45_000 });
  const [mic, setMic] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [startError, setStartError] = useState<unknown>(null);
  const started = useRef(false);

  async function askMic() {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      setMic('granted');
      return true;
    } catch {
      setMic('denied');
      return false;
    }
  }

  async function join(withMic: boolean) {
    if (started.current) return;
    started.current = true;
    try {
      await session.start({ tracks: { microphone: { enabled: withMic } } });
    } catch (e) {
      started.current = false;
      setStartError(e);
    }
  }

  useEffect(() => () => void session.end(), []); // eslint-disable-line react-hooks/exhaustive-deps

  if (startError) {
    return (
      <div className="mx-auto max-w-lg">
        <ApiErrorView error={startError} />
      </div>
    );
  }

  if (!started.current && mic !== 'granted') {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-xl border border-line bg-white p-8 text-center">
        <Mic className="size-8 text-brand" aria-hidden />
        <h2 className="text-lg font-semibold text-navy">Allow your microphone</h2>
        <p className="text-sm text-muted">The AI teacher listens so you can interrupt and ask questions out loud, just like in class. Audio is only used during this lesson.</p>
        {mic === 'denied' && <ErrorState message="Microphone blocked. You can still join and type your questions instead." />}
        <div className="flex flex-wrap justify-center gap-2">
          <Button variant="accent" onClick={async () => { if (await askMic()) await join(true); }}>Allow microphone & join</Button>
          {mic === 'denied' && <Button variant="outline" onClick={() => { setMic('granted'); void join(false); }}>Join with typing only</Button>}
        </div>
      </div>
    );
  }

  return (
    <SessionProvider session={session}>
      <RoomAudioRenderer />
      <StartAudio label="Click to enable the teacher’s audio" className="mb-3 rounded-lg bg-amber px-4 py-2 text-sm font-medium text-navy" />
      <Stage {...props} session={session} />
    </SessionProvider>
  );
}

function Stage({ lessonId, teacherLabel, teacherPhoto, topic, maxMinutes, mode, onEnded, session }: Parameters<typeof LessonRoom>[0] & { session: ReturnType<typeof useSession> }) {
  const agent = useAgent();
  const { messages, send } = useSessionMessages(session);
  const { textStreams: boardStreams } = useTextStream('ustaad.board');
  const { textStreams: quizStreams } = useTextStream('ustaad.quiz');
  const { textStreams: statusStreams } = useTextStream('ustaad.status');
  const [tab, setTab] = useState('board');
  const [typed, setTyped] = useState('');
  const [micOn, setMicOn] = useState(true);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const ending = useRef(false);

  const board = useMemo(() => boardStreams.map((s) => safeJson<BoardCard>(s.text)).filter(Boolean).reverse() as BoardCard[], [boardStreams]);
  const quiz = useMemo(() => quizStreams.map((s) => safeJson<QuizMsg>(s.text)).filter(Boolean) as QuizMsg[], [quizStreams]);
  const quizQs = [...quiz].reverse().find((q) => q.questions)?.questions;
  const quizResult = [...quiz].reverse().find((q) => q.result)?.result;
  const voiceOnly = mode === 'voice_only' || statusStreams.some((s) => safeJson<{ mode?: string }>(s.text)?.mode === 'voice_only');
  const agentEnded = statusStreams.some((s) => safeJson<{ state?: string }>(s.text)?.state === 'ended');

  useEffect(() => {
    if (board.length) setTab('board');
  }, [board.length]);
  useEffect(() => {
    if (quizQs) setTab('quiz');
  }, [quizQs]);
  useEffect(() => {
    if (agent.isConnected && !startedAt) setStartedAt(Date.now());
  }, [agent.isConnected, startedAt]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const end = async () => {
    if (ending.current) return;
    ending.current = true;
    // mark the lesson over first, so a reconnect during teardown can't get a token (and re-dispatch the agent)
    await api(`/lessons/${lessonId}/end`, { method: 'POST' }).catch(() => {});
    await session.end().catch(() => {});
    onEnded();
  };
  useEffect(() => {
    if (agentEnded) {
      const t = setTimeout(() => void end(), 4000); // let the goodbye finish
      return () => clearTimeout(t);
    }
  }, [agentEnded]); // eslint-disable-line react-hooks/exhaustive-deps

  const remaining = startedAt ? Math.max(0, maxMinutes * 60 - Math.floor((now - startedAt) / 1000)) : maxMinutes * 60;
  const stateLabel = !session.isConnected
    ? 'Connecting…'
    : agent.state === 'failed'
      ? 'The teacher could not join'
      : !agent.isConnected
        ? 'Waiting for your teacher to join…'
        : agent.state === 'thinking'
          ? 'Teacher is thinking…'
          : agent.state === 'speaking'
            ? 'Teaching'
            : 'Listening';

  const toggleMic = async () => {
    const next = !micOn;
    await session.room.localParticipant.setMicrophoneEnabled(next).catch(() => {});
    setMicOn(next);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        <div className="relative overflow-hidden rounded-2xl bg-navy lg:col-span-3" style={{ aspectRatio: '4 / 5', maxHeight: '72vh' }}>
          {!voiceOnly && agent.cameraTrack ? (
            <VideoTrack trackRef={agent.cameraTrack} className="size-full object-cover" />
          ) : (
            <VoiceOnlyStage photo={teacherPhoto} label={teacherLabel} agent={agent} />
          )}
          <div className="absolute left-3 top-3 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white" role="note">
            AI-generated lesson · not a recording of {teacherLabel}
          </div>
          <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-xs text-white" aria-live="polite">
            <span className={cn('size-2 rounded-full', agent.isConnected ? 'bg-success' : 'animate-pulse bg-amber')} aria-hidden />
            {stateLabel}
          </div>
          <div className="absolute right-3 top-3 rounded-full bg-black/60 px-3 py-1 font-mono text-xs text-white" aria-label="Time remaining">
            {String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}
          </div>
        </div>
        <div className="flex min-h-80 flex-col rounded-2xl border border-line bg-white p-3 lg:col-span-2" style={{ maxHeight: '72vh' }}>
          <p className="px-1 text-xs text-muted">Topic</p>
          <p className="px-1 font-semibold text-navy">{topic}</p>
          <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
            <TabsList>
              <TabsTrigger value="board">Board {board.length ? <Badge>{board.length}</Badge> : null}</TabsTrigger>
              <TabsTrigger value="transcript">Transcript</TabsTrigger>
              <TabsTrigger value="quiz">Quiz {quizQs ? <Sparkles className="size-3 text-amber" /> : null}</TabsTrigger>
            </TabsList>
            <TabsContent value="board" className="min-h-0 flex-1 overflow-y-auto">
              {!board.length ? <p className="p-2 text-sm text-muted">Key points appear here as your teacher explains.</p> : (
                <ul className="flex flex-col gap-3">
                  {board.map((c, i) => (
                    <li key={c.at + i} className={cn('rounded-xl border p-3', i === 0 ? 'border-amber bg-amber/10' : 'border-line')}>
                      <p className="font-semibold text-navy">{c.title}</p>
                      <ul className="mt-1 list-disc pl-5 text-sm">{c.points.map((p) => <li key={p}>{p}</li>)}</ul>
                    </li>
                  ))}
                </ul>
              )}
            </TabsContent>
            <TabsContent value="transcript" className="min-h-0 flex-1 overflow-y-auto">
              <Transcript messages={messages} teacherLabel={teacherLabel} />
            </TabsContent>
            <TabsContent value="quiz" className="min-h-0 flex-1 overflow-y-auto">
              {!quizQs ? <p className="p-2 text-sm text-muted">Near the end your teacher will ask 2–3 quick questions out loud.</p> : (
                <ol className="flex flex-col gap-2">
                  {quizQs.map((q) => <li key={q.n} className="rounded-lg border border-line p-3 text-sm"><span className="font-semibold text-amber">Q{q.n}.</span> {q.q}</li>)}
                </ol>
              )}
              {quizResult && <p className="mt-3 rounded-lg bg-success/10 p-3 text-sm font-medium text-success">Score: {quizResult.correct} / {quizResult.total}</p>}
            </TabsContent>
          </Tabs>
        </div>
      </div>
      {agent.state === 'failed' && <ErrorState message="The AI teacher didn’t join. Check that the agent is running (`lk agent dev`) or try again in a minute." />}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-3">
        <Button variant={micOn ? 'outline' : 'danger'} onClick={toggleMic} aria-pressed={!micOn} disabled={!session.isConnected}>
          {micOn ? <Mic /> : <MicOff />} {micOn ? 'Mute' : 'Unmute'}
        </Button>
        <form
          className="flex min-w-60 flex-1 gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!typed.trim()) return;
            void send(typed.trim()); // agents read typed text from the lk.chat topic
            setTyped('');
          }}
        >
          <Input aria-label="Type a question" placeholder="Or type a question…" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={!session.isConnected} />
          <Button type="submit" variant="outline" aria-label="Send" disabled={!typed.trim()}><Send /></Button>
        </form>
        <Button variant="danger" onClick={end}><PhoneOff /> End lesson</Button>
      </div>
    </div>
  );
}

function Transcript({ messages, teacherLabel }: { messages: ReturnType<typeof useSessionMessages>['messages']; teacherLabel: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: 'end' }), [messages.length]);
  if (!messages.length) return <p className="p-2 text-sm text-muted">Live captions appear here.</p>;
  return (
    <ul className="flex flex-col gap-2 text-sm" aria-live="polite">
      {messages.map((m) => {
        const mine = m.type === 'userTranscript' || (m.type !== 'agentTranscript' && m.from?.isLocal);
        return (
          <li key={m.id} className={cn('rounded-lg px-3 py-2', mine ? 'ml-6 bg-brand/10' : 'mr-6 bg-paper')}>
            <span className="block text-[11px] font-medium text-muted">{mine ? 'You' : teacherLabel}</span>
            {m.message}
          </li>
        );
      })}
      <div ref={end} />
    </ul>
  );
}

function VoiceOnlyStage({ photo, label, agent }: { photo?: string; label: string; agent: ReturnType<typeof useAgent> }) {
  const volume = useTrackVolume(agent.microphoneTrack);
  const ring = 8 + Math.min(1, volume * 4) * 28;
  return (
    <div className="flex size-full flex-col items-center justify-center gap-4">
      <div className="rounded-full transition-[box-shadow] duration-100" style={{ boxShadow: `0 0 0 ${ring}px rgba(233,162,59,0.35)` }}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={label} className="size-44 rounded-full object-cover" />
        ) : (
          <div className="grid size-44 place-items-center rounded-full bg-brand text-5xl font-semibold text-white">{label.split(' ').find((w) => !/^(AI|Sir|Dr\.?|Mr\.?|Ms\.?|Mrs\.?|Prof\.?|Miss)$/i.test(w))?.[0] ?? label[0]}</div>
        )}
      </div>
      <p className="text-sm text-white/70">Voice lesson</p>
    </div>
  );
}

function safeJson<T>(s: string): T | null {
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}
