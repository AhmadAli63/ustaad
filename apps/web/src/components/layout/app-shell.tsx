'use client';
import { Bell, BookOpen, CalendarDays, GraduationCap, LayoutDashboard, LogOut, Search, Shield, Upload, Video } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { useRequireUser, useSession } from '@/lib/session';
import type { Me } from '@/lib/types';
import { cn } from '@/lib/utils';

const NAV: { href: string; label: string; icon: typeof BookOpen; roles?: Me['role'][] }[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/plan', label: 'Study plan', icon: CalendarDays },
  { href: '/lessons', label: 'My lessons', icon: Video },
  { href: '/upload', label: 'Upload', icon: Upload },
  { href: '/teacher/avatar', label: 'My AI avatar', icon: GraduationCap, roles: ['teacher'] },
  { href: '/moderation', label: 'Moderation', icon: Shield, roles: ['moderator'] },
  { href: '/admin', label: 'Admin', icon: Shield, roles: ['admin'] },
];

export function AppShell({ children, roles, wide }: { children: React.ReactNode; roles?: Me['role'][]; wide?: boolean }) {
  const { me, loading, allowed } = useRequireUser({ roles });
  const { logout } = useSession();
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const notes = useApi<{ unread: number }>(me ? '/notifications' : null);

  if (loading) return <LoadingBlock />;
  const items = NAV.filter((n) => !n.roles || n.roles.includes(me!.role) || (me!.role === 'admin' && n.href !== '/teacher/avatar'));

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-line bg-navy text-white">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
            <span className="grid size-7 place-items-center rounded-md bg-amber text-navy">U</span>
            Ustaad
          </Link>
          <nav className="hidden flex-1 items-center gap-1 lg:flex" aria-label="Main">
            {items.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  'flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-white/80 hover:bg-white/10 hover:text-white',
                  path.startsWith(n.href) && 'bg-white/10 text-white',
                )}
              >
                <n.icon className="size-4" aria-hidden />
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Link href="/dashboard#notifications" className="relative rounded-md p-2 hover:bg-white/10" aria-label="Notifications">
              <Bell className="size-4" />
              {!!notes.data?.unread && (
                <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-amber px-1 text-[10px] font-bold text-navy">
                  {notes.data.unread}
                </span>
              )}
            </Link>
            <span className="hidden text-sm text-white/80 sm:inline">{me!.name}</span>
            <button
              className="rounded-md p-2 hover:bg-white/10"
              aria-label="Log out"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
            >
              <LogOut className="size-4" />
            </button>
            <button className="rounded-md p-2 hover:bg-white/10 lg:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
              ☰
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-white/10 px-4 py-2 lg:hidden" aria-label="Mobile">
            {items.map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-white/10">
                <n.icon className="size-4" aria-hidden />
                {n.label}
              </Link>
            ))}
          </nav>
        )}
      </header>
      <main className={cn('mx-auto px-4 py-6', wide ? 'max-w-7xl' : 'max-w-6xl')}>
        {allowed ? children : <p className="text-sm text-muted">You do not have access to this page.</p>}
      </main>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold text-navy">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}
