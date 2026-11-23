'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/input';
import { ErrorState } from '@/components/ui/states';
import { api } from '@/lib/api';
import { GoogleButton } from '../google-button';

export default function SignupPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ email: string; devCode?: string }>('/auth/signup', {
        method: 'POST',
        body: { name: f.get('name'), email: f.get('email'), password: f.get('password') },
      });
      const q = new URLSearchParams({ email: res.email, ...(res.devCode ? { dev: res.devCode } : {}) });
      router.push(`/verify?${q}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign up failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold text-navy">Create your account</h1>
      <p className="mb-6 mt-1 text-sm text-muted">
        Already registered?{' '}
        <Link className="text-brand underline" href="/login">
          Log in
        </Link>
      </p>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {error && <ErrorState message={error} />}
        <Field label="Full name" htmlFor="name">
          <Input id="name" name="name" autoComplete="name" required minLength={2} />
        </Field>
        <Field label="University email" htmlFor="email" hint="Use your university email, e.g. fa24-bse-012@students.example.edu.pk">
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters">
          <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={8} />
        </Field>
        <Button type="submit" disabled={busy}>
          {busy ? 'Creating…' : 'Sign up'}
        </Button>
      </form>
      <GoogleButton />
    </>
  );
}
