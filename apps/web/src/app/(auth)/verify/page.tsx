'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';

function VerifyForm() {
  const params = useSearchParams();
  const router = useRouter();
  const { refresh } = useSession();
  const email = params.get('email') ?? '';
  const dev = params.get('dev');
  const [code, setCode] = useState(dev ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/auth/verify', { method: 'POST', body: { email, code } });
      await refresh();
      router.push('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold text-navy">Verify your email</h1>
      <p className="mb-6 mt-1 text-sm text-muted">We sent a 6-digit code to {email || 'your email'}.</p>
      {dev && (
        <p className="mb-4 rounded-lg bg-amber/15 p-3 text-xs text-navy">
          Dev mode: no email provider is configured, so the code was printed in the API console and pre-filled here.
        </p>
      )}
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <ErrorState message={error} />}
        <Field label="Verification code" htmlFor="code">
          <Input
            id="code"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            className="text-center text-lg tracking-[0.5em]"
            required
          />
        </Field>
        <Button type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Verifying…' : 'Verify'}
        </Button>
        <Button
          type="button"
          variant="link"
          onClick={async () => {
            await api('/auth/resend-code', { method: 'POST', body: { email } });
            toast.success('A new code is on its way');
          }}
        >
          Resend code
        </Button>
      </form>
    </>
  );
}

export default function VerifyPage() {
  return (
    <Suspense>
      <VerifyForm />
    </Suspense>
  );
}
