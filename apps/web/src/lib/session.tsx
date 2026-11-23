'use client';
import { useRouter } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import type { Me } from './types';

type Session = { me: Me | null; loading: boolean; refresh: () => Promise<Me | null>; logout: () => Promise<void> };
const Ctx = createContext<Session>({ me: null, loading: true, refresh: async () => null, logout: async () => {} });

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ user: Me }>('/auth/me');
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
    if (!me) router.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    else if (!me.onboarded && !opts.allowNotOnboarded && me.role === 'student') router.replace('/onboarding');
  }, [me, loading, router, opts.allowNotOnboarded]);
  return { me, loading: loading || !me, allowed: !!allowed };
}
