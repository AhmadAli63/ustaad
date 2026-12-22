'use client';
import { Circle, Mic, Play, RotateCcw, Square, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { VOICE_SCRIPT } from '@ustaad/shared';
import { Button } from '@/components/ui/button';

const MIN_S = 20;
const MAX_S = 30;

/** Records 20–30 s with MediaRecorder (webm/opus), with a level meter, timer, playback and re-record. */
export function VoiceRecorder({ value, onChange }: { value: Blob | null; onChange: (b: Blob | null) => void }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stopAll = useRef<() => void>(() => {});
  const fileInput = useRef<HTMLInputElement>(null);
  const url = value ? URL.createObjectURL(value) : null;
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => stopAll.current(), []);

  async function start() {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError('Microphone permission was denied. You can upload an MP3/WAV file instead.');
      return;
    }
    const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => onChange(new Blob(chunks, { type: mr.mimeType.split(';')[0] || 'audio/webm' }));

    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Uint8Array(analyser.fftSize);
    let raf = 0;
    const tick = () => {
      analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      setLevel(peak / 128);
      raf = requestAnimationFrame(tick);
    };
    tick();
    const startAt = Date.now();
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - startAt) / 1000);
      setSeconds(s);
      if (s >= MAX_S) stopAll.current();
    }, 250);
    stopAll.current = () => {
      clearInterval(timer);
      cancelAnimationFrame(raf);
      if (mr.state !== 'inactive') mr.stop();
      stream.getTracks().forEach((t) => t.stop());
      void ctx.close();
      setRecording(false);
      setLevel(0);
    };
    onChange(null);
    setSeconds(0);
    mr.start(250);
    rec.current = mr;
    setRecording(true);
  }

  return (
    <div className="flex flex-col gap-3">
      <blockquote className="rounded-lg border-l-4 border-amber bg-amber/10 p-3 text-sm leading-relaxed">{VOICE_SCRIPT}</blockquote>
      <div className="flex flex-wrap items-center gap-3">
        {!recording ? (
          <Button type="button" variant={value ? 'outline' : 'default'} onClick={start}>
            {value ? <RotateCcw /> : <Mic />} {value ? 'Re-record' : 'Start recording'}
          </Button>
        ) : (
          <Button type="button" variant="danger" onClick={() => stopAll.current()} disabled={seconds < MIN_S}>
            <Square /> {seconds < MIN_S ? `Keep reading… ${MIN_S - seconds}s` : 'Stop'}
          </Button>
        )}
        {recording && (
          <span className="flex items-center gap-2 text-sm tabular-nums text-danger">
            <Circle className="size-3 animate-pulse fill-current" aria-hidden /> 0:{String(seconds).padStart(2, '0')} / 0:{MAX_S}
          </span>
        )}
        <div className="h-2 w-40 overflow-hidden rounded-full bg-black/10" role="meter" aria-label="Input level" aria-valuenow={Math.round(level * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-success transition-[width] duration-75" style={{ width: `${Math.min(100, level * 140)}%` }} />
        </div>
      </div>
      {url && !recording && (
        <div className="flex items-center gap-2">
          <Play className="size-4 text-brand" aria-hidden />
          <audio controls src={url} className="h-9" aria-label="Recorded sample" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>Or upload a recording:</span>
        <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
          <Upload /> {value instanceof File ? 'Change audio file' : 'Choose audio file'}
        </Button>
        {value instanceof File && <span className="max-w-[14rem] truncate">{value.name}</span>}
        <span>MP3, WAV, WebM or OGG</span>
        <input
          ref={fileInput}
          type="file"
          accept="audio/mpeg,audio/wav,audio/x-wav,audio/webm,audio/ogg"
          aria-label="Voice sample file"
          className="sr-only"
          onChange={(e) => {
            onChange(e.target.files?.[0] ?? null);
            e.target.value = '';
          }}
        />
      </div>
      {error && <p className="text-xs text-danger" role="alert">{error}</p>}
    </div>
  );
}
