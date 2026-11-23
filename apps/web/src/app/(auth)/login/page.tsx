'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { api, ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Me } from '@/lib/types';
import { GoogleButton } from '../google-button';

const OAUTH_ERRORS: Record<string, string> = {
  email_domain: 'Please sign in with your university email.',
  oauth_state: 'Sign-in expired, please try again.',
};

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { refresh } = useSession();
  const [error, setError] = useState<string | null>(OAUTH_ERRORS[params.get('error') ?? ''] ?? null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get('email'));
    setBusy(true);
    setError(null);
    try {
      const { user } = await api<{ user: Me }>('/auth/login', { method: 'POST', body: { email, password: form.get('password') } });
      await refresh();
      router.push(params.get('next') ?? (user.onboarded || user.role !== 'student' ? '/dashboard' : '/onboarding'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 403 && /verify/i.test(err.message)) {
        router.push(`/verify?email=${encodeURIComponent(email)}`);
        return;
      }
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold text-navy">Log in</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        New here?{' '}
        <Link className="text-brand underline" href="/signup">
          Create an account
        </Link>
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <ErrorState message={error} />}
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </form>
      <GoogleButton />
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
