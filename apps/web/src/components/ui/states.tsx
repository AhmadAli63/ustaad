import { AlertTriangle, Inbox, Loader2, PlugZap } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" className={cn('inline-flex items-center gap-2 text-sm text-muted', className)}>
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label}
    </span>
  );
}

export function LoadingBlock({ label }: { label?: string }) {
  return (
    <div className="flex min-h-40 items-center justify-center">
      <Spinner label={label} />
    </div>
  );
}

export function EmptyState({ title, body, action, icon }: { title: string; body?: string; action?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line bg-white/60 px-6 py-10 text-center">
      <div className="text-muted">{icon ?? <Inbox className="size-6" aria-hidden />}</div>
      <p className="font-medium text-navy">{title}</p>
      {body && <p className="max-w-md text-sm text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex-1">{message}</div>
      {retry && (
        <button onClick={retry} className="font-medium underline">
          Retry
        </button>
      )}
    </div>
  );
}

/** Shown when the API answers 503 not_configured. */
export function NotConfigured({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber/50 bg-amber/10 p-4 text-sm text-navy">
      <PlugZap className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div>{message}</div>
    </div>
  );
}

export function ApiErrorView({ error, retry }: { error: unknown; retry?: () => void }) {
  const e = error as { code?: string; message?: string };
  if (e?.code === 'not_configured') return <NotConfigured message={e.message ?? 'Not configured'} />;
  return <ErrorState message={e?.message ?? 'Something went wrong'} retry={retry} />;
}
