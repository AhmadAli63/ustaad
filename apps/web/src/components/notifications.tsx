'use client';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api } from '@/lib/api';
import type { Notification } from '@/lib/types';
import { cn, formatDate } from '@/lib/utils';

export function NotificationsCard() {
  const { data, loading, reload } = useApi<{ items: Notification[]; unread: number }>('/notifications');
  return (
    <Card id="notifications">
      <CardHeader className="flex-row items-center justify-between">
        <CardTitle>Notifications {data?.unread ? `(${data.unread})` : ''}</CardTitle>
        {!!data?.unread && (
          <Button size="sm" variant="ghost" onClick={async () => { await api('/notifications/read-all', { method: 'POST' }); void reload(); }}>
            Mark all read
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {loading && !data ? <LoadingBlock /> : !data?.items.length ? (
          <EmptyState title="You’re all caught up" />
        ) : (
          <ul className="flex max-h-96 flex-col divide-y divide-line overflow-y-auto">
            {data.items.slice(0, 15).map((n) => {
              const inner = (
                <>
                  <p className={cn('text-sm', !n.read && 'font-semibold text-navy')}>{n.title}</p>
                  {n.body && <p className="whitespace-pre-line text-xs text-muted">{n.body}</p>}
                  <p className="text-[11px] text-muted">{formatDate(n.createdAt, { hour: '2-digit', minute: '2-digit' })}</p>
                </>
              );
              const mark = () => { if (!n.read) void api(`/notifications/${n._id}/read`, { method: 'POST' }).then(reload); };
              return (
                <li key={n._id} className="py-2">
                  {n.link ? <Link href={n.link} onClick={mark} className="block hover:opacity-80">{inner}</Link> : <button className="w-full text-left" onClick={mark}>{inner}</button>}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
