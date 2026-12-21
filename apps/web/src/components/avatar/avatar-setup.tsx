'use client';
import { AlertTriangle, ImagePlus, RotateCw, Trash2, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { CONSENT_VERSION, consentStatement } from '@ustaad/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiErrorView, LoadingBlock, NotConfigured } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api, API_URL } from '@/lib/api';
import { teacherName, type TeacherRef } from '@/lib/types';
import { formatDate } from '@/lib/utils';
import { VoiceRecorder } from './voice-recorder';

type AvatarInfo = {
  status: string; statusReason?: string; photoUrl?: string; cartesiaVoiceId?: string; voiceId?: string; voiceProvider?: string; voiceReference?: boolean; avatarProvider?: string; anamAvatarId?: string; withdrawnAt?: string; hasVoiceSample?: boolean;
  consent?: { given: boolean; onBehalf: boolean; statementText: string; at: string };
};
type Resp = { teacher: TeacherRef; avatar: AvatarInfo; services: { cloudinary: boolean; voice: 'elevenlabs' | 'fishaudio' | 'cartesia' | null; video: 'anam' | 'lemonslice' | null; fishReference?: boolean } };
const PROVIDER_LABEL: Record<string, string> = { elevenlabs: 'ElevenLabs', fishaudio: 'Fish Audio', cartesia: 'Cartesia', anam: 'Anam', lemonslice: 'LemonSlice' };

const STATUS: Record<string, { label: string; v: 'success' | 'amber' | 'muted' | 'danger' }> = {
  ready: { label: 'Ready', v: 'success' },
  processing: { label: 'Processing…', v: 'amber' },
  none: { label: 'Not set up', v: 'muted' },
  withdrawn: { label: 'Withdrawn', v: 'muted' },
  failed: { label: 'Failed', v: 'danger' },
};

export function AvatarSetup({ endpoint, onBehalf }: { endpoint: string; onBehalf: boolean }) {
  const { data, loading, error, reload } = useApi<Resp>(endpoint);
  const [photo, setPhoto] = useState<File | null>(null);
  const [voice, setVoice] = useState<Blob | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [pastedVoice, setPastedVoice] = useState('');
  const [attaching, setAttaching] = useState(false);
  const [referencing, setReferencing] = useState(false);

  if (loading && !data) return <LoadingBlock />;
  if (error || !data) return <ApiErrorView error={error} retry={reload} />;
  const name = teacherName(data.teacher);
  const statement = consentStatement(data.teacher.name, onBehalf);
  const a = data.avatar;
  const photoUrl = photo ? URL.createObjectURL(photo) : null;

  const live = a.status !== 'withdrawn' && a.status !== 'none' && !!a.consent?.given;
  const storedPhoto = live && !!a.photoUrl;
  const storedVoice = live && !!a.hasVoiceSample;
  const canSave = (!!photo || !!voice) && (!!photo || storedPhoto) && (!!voice || storedVoice) && agreed && !busy;

  async function submit(retry = false) {
    if (!retry && !canSave) return;
    const fd = new FormData();
    if (!retry && photo) fd.set('photo', photo);
    if (!retry && voice) fd.set('voiceSample', voice, voice instanceof File ? voice.name : `voice.${voice.type.includes('ogg') ? 'ogg' : 'webm'}`);
    fd.set('consent', String(agreed));
    fd.set('statementVersion', CONSENT_VERSION);
    fd.set('statementText', statement);
    fd.set('onBehalf', String(onBehalf));
    setBusy(true);
    setSubmitError(null);
    try {
      await api(endpoint, { method: 'POST', body: fd });
      toast.success(retry ? 'Retried' : 'Avatar saved');
      setPhoto(null);
      setVoice(null);
      setAgreed(false);
      void reload();
    } catch (e) {
      setSubmitError(e);
    } finally {
      setBusy(false);
    }
  }

  async function testVoice() {
    try {
      const res = await fetch(`${API_URL}/api${endpoint}/test-voice`, { method: 'POST', credentials: 'include' });
      if (!res.ok) throw new Error(((await res.json()) as { error?: { message?: string } }).error?.message ?? 'Failed');
      void new Audio(URL.createObjectURL(await res.blob())).play();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function attachVoice() {
    setAttaching(true);
    try {
      await api(`${endpoint}/voice`, { method: 'PUT', body: { voiceId: pastedVoice.trim() } });
      toast.success('Voice attached');
      setPastedVoice('');
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setAttaching(false);
    }
  }

  async function useSample() {
    setReferencing(true);
    try {
      await api(`${endpoint}/voice-reference`, { method: 'PUT' });
      toast.success('Voice set: Fish Audio will speak in the recorded voice');
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setReferencing(false);
    }
  }

  async function withdraw() {
    if (!window.confirm(`Withdraw permission for ${name}? This deletes the photo, voice sample and voice copy. Lessons will stop.`)) return;
    try {
      await api(endpoint, { method: 'DELETE' });
      toast.success('Permission withdrawn and data deleted');
      void reload();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>Current status</CardTitle>
          <CardDescription>{name}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          <Badge className="self-start" variant={STATUS[a.status]?.v}>{STATUS[a.status]?.label ?? a.status}</Badge>
          {a.statusReason && <p className="text-xs text-muted">{a.statusReason}</p>}
          {a.photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.photoUrl} alt={`${name} avatar photo`} className="h-48 w-32 rounded-lg object-cover" />
          )}
          <p>
            Voice:{' '}
            {a.voiceId || a.cartesiaVoiceId
              ? `cloned (${PROVIDER_LABEL[a.voiceProvider ?? 'cartesia']})`
              : a.voiceReference
                ? 'copied from the sample (Fish Audio, free)'
                : a.status === 'ready'
                  ? 'stock voice'
                  : '—'}
          </p>
          {data.services.fishReference && a.consent?.given && a.photoUrl && !a.voiceReference && !a.voiceId && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-line p-3">
              <p className="text-xs font-medium">Free voice copy</p>
              <p className="text-xs text-muted">No clone needed: Fish Audio speaks in the voice of the recorded sample on every lesson.</p>
              <Button size="sm" className="self-start" disabled={referencing} onClick={useSample}>{referencing ? 'Setting up…' : 'Use the recorded sample'}</Button>
            </div>
          )}
          <p>Video: {a.avatarProvider ? `${PROVIDER_LABEL[a.avatarProvider]} avatar` : a.status === 'ready' ? 'photo only (voice lesson)' : '—'}</p>
          {a.consent?.given && <p className="text-xs text-muted">Consent {a.consent.onBehalf ? '(on behalf, by admin)' : '(by teacher)'} on {formatDate(a.consent.at)}</p>}
          {a.withdrawnAt && <p className="text-xs text-muted">Withdrawn on {formatDate(a.withdrawnAt)}</p>}
          {(data.services.voice === 'fishaudio' || data.services.voice === 'elevenlabs') && a.consent?.given && a.photoUrl && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-line p-3">
              <label htmlFor="fish-voice" className="text-xs font-medium">Use an existing voice</label>
              <p className="text-xs text-muted">
                {data.services.voice === 'elevenlabs'
                  ? 'Already cloned this voice in ElevenLabs (Voices → your voice → ID)? Paste its voice ID here.'
                  : <>Clone the voice for free at <a className="text-brand underline" href="https://fish.audio/app/" target="_blank" rel="noreferrer">fish.audio</a> using the recorded sample, then paste the voice ID from its page here.</>}
              </p>
              <div className="flex gap-1.5">
                <Input id="fish-voice" placeholder={`${PROVIDER_LABEL[data.services.voice]} voice ID`} value={pastedVoice} onChange={(e) => setPastedVoice(e.target.value)} className="h-8 text-xs" />
                <Button size="sm" disabled={attaching || pastedVoice.trim().length < 8} onClick={attachVoice}>{attaching ? '…' : 'Use'}</Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {a.status === 'failed' && storedPhoto && storedVoice && (
              <Button size="sm" variant="accent" disabled={busy} onClick={() => submit(true)}><RotateCw /> {busy ? 'Retrying…' : 'Retry'}</Button>
            )}
            {a.status === 'ready' && <Button size="sm" variant="outline" onClick={testVoice}><Volume2 /> Test voice</Button>}
            {['ready', 'failed', 'processing'].includes(a.status) && <Button size="sm" variant="danger" onClick={withdraw}><Trash2 /> Withdraw</Button>}
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>{a.status === 'ready' ? 'Replace photo & voice' : 'Set up the AI Teacher'}</CardTitle>
          <CardDescription>Students see an AI avatar made from this photo, speaking in a copy of this voice. Every lesson is labelled AI-generated.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {!data.services.cloudinary && <NotConfigured message="Not configured: add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET to .env (the avatar service needs a public photo URL)." />}
          {!data.services.voice && <NotConfigured message="No voice-clone provider: add ELEVENLABS_API_KEY, FISH_API_KEY (free model) or CARTESIA_API_KEY to .env. Lessons will use a stock voice." />}
          {!data.services.video && <NotConfigured message="No video-avatar provider: add ANAM_API_KEY (free plan) or LEMONSLICE_API_KEY to .env. Lessons run voice-only with the photo." />}
          {(data.services.voice || data.services.video) && (
            <p className="text-xs text-muted">
              Using {data.services.video ? `${PROVIDER_LABEL[data.services.video]} for the video avatar` : 'no video avatar'} and {data.services.voice ? `${PROVIDER_LABEL[data.services.voice]} for the voice copy` : 'a stock voice'}.
            </p>
          )}

          <section>
            <h3 className="mb-2 font-semibold text-navy">1. Photo{storedPhoto && <span className="ml-2 text-xs font-normal text-muted">(optional: leave empty to keep the current photo)</span>}</h3>
            <div className="flex flex-wrap gap-4">
              <div className="relative grid h-[280px] w-[184px] place-items-center overflow-hidden rounded-xl border-2 border-dashed border-line bg-paper">
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl} alt="Selected photo preview" className="size-full object-cover" />
                ) : (
                  <ImagePlus className="size-8 text-muted" aria-hidden />
                )}
                {/* portrait crop guide: the avatar renders ~368×560 and centre-crops */}
                <div className="pointer-events-none absolute inset-0 border-[3px] border-amber/80" aria-hidden />
                <div className="pointer-events-none absolute left-1/2 top-[18%] h-[42%] w-[46%] -translate-x-1/2 rounded-[50%] border-2 border-dashed border-white/80" aria-hidden />
              </div>
              <div className="flex max-w-sm flex-col gap-2 text-sm">
                <ul className="list-disc pl-5 text-muted">
                  <li>One front-facing, well-lit photo</li>
                  <li>Face and mouth clearly visible, neutral expression</li>
                  <li>Plain background, shoulders up</li>
                  <li>JPG, PNG or WebP, up to 8 MB (square crops work best; at least 1152 px)</li>
                </ul>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label="Photo"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (f && f.size > 8 * 1024 * 1024) return toast.error('Photo must be 8 MB or smaller');
                    setPhoto(f);
                  }}
                />
              </div>
            </div>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-navy">2. Voice sample (20–30 seconds){storedVoice && <span className="ml-2 text-xs font-normal text-muted">(optional: leave empty to keep the current sample)</span>}</h3>
            <p className="mb-2 text-sm text-muted">Read this paragraph at a normal teaching pace in a quiet room.</p>
            <VoiceRecorder value={voice} onChange={setVoice} />
          </section>

          <section className="rounded-xl border border-amber/60 bg-amber/5 p-4">
            <h3 className="mb-2 flex items-center gap-2 font-semibold text-navy"><AlertTriangle className="size-4 text-amber" aria-hidden /> 3. Consent (required)</h3>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-1 size-4" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
              <span>{statement}</span>
            </label>
            {onBehalf && <p className="mt-2 text-xs text-muted">This is recorded as consent given on the teacher’s behalf by you (statement {CONSENT_VERSION}).</p>}
          </section>

          {!!submitError && <ApiErrorView error={submitError} />}
          <Button variant="accent" size="lg" disabled={!canSave} onClick={() => submit()}>
            {busy ? 'Uploading & cloning voice…' : 'Save AI Teacher'}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
