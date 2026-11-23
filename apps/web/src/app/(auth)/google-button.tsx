'use client';
import { Button } from '@/components/ui/button';
import { useApi } from '@/hooks/use-api';
import { API_URL } from '@/lib/api';

export function GoogleButton() {
  const { data } = useApi<{ google: boolean }>('/auth/providers');
  if (!data?.google) return null;
  return (
    <>
      <div className="my-4 flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>
      <Button variant="outline" className="w-full" asChild>
        <a href={`${API_URL}/api/auth/google`}>Continue with Google</a>
      </Button>
    </>
  );
}
