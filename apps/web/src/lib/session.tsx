'use client';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import type { Me } from './types';

type Session = { me: Me | null; loading: boolean; refresh: () => Promise<Me | null>; logout: () => Promise<void> };
const Ctx = createContext<Session>({ me: null, loading: true, refresh: async () => null, logout: async () => {} });

/** Set while logging out, so pages don't remember themselves as the place to return to after the next login. */
let loggingOut = false;

/** Where to go after login: the remembered page only if it is a local path this role can open. */
export function afterLoginPath(next: string | null, user: Me): string {
  const home = user.onboarded || user.role !== 'student' ? '/dashboard' : '/onboarding';
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/login')) return home;
  const needs: [string, Me['role'][]][] = [['/admin', []], ['/moderation', ['moderator']], ['/teacher', ['teacher']]];
  const rule = needs.find(([prefix]) => next === prefix || next.startsWith(`${prefix}/`));
  if (rule && user.role !== 'admin' && !rule[1].includes(user.role)) return home;
  return next;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ user: Me }>('/auth/me');
      loggingOut = false;
      setMe(res.user);
      return res.user;
    } catch {
      setMe(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(async () => {
    loggingOut = true;
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setMe(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return <Ctx.Provider value={{ me, loading, refresh, logout }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);

/** Redirects to /login when logged out, /onboarding when a student isn't onboarded. */
export function useRequireUser(opts: { roles?: Me['role'][]; allowNotOnboarded?: boolean } = {}) {
  const { me, loading } = useSession();
  const router = useRouter();
  const allowed = !opts.roles || (me && (me.role === 'admin' || opts.roles.includes(me.role)));
  useEffect(() => {
    if (loading) return;
    if (!me) router.replace(loggingOut ? '/login' : `/login?next=${encodeURIComponent(window.location.pathname)}`);
    else if (!me.onboarded && !opts.allowNotOnboarded && me.role === 'student') router.replace('/onboarding');
  }, [me, loading, router, opts.allowNotOnboarded]);
  return { me, loading: loading || !me, allowed: !!allowed };
}
