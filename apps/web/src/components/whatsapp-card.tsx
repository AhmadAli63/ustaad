'use client';
import { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LoadingBlock } from '@/components/ui/states';
import { useApi } from '@/hooks/use-api';
import { api, ApiError } from '@/lib/api';

type Status = { enabled: boolean; botNumber: string | null; chatLink: string | null; linked: boolean; phone: string | null };
type LinkCode = { code: string; expiresAt: string; chatLink: string | null; botNumber: string };

/** "Ask the tutor on WhatsApp": link this account to a WhatsApp number with a one-time code. */
export function WhatsappCard() {
  const { data, loading, reload } = useApi<Status>('/whatsapp');
  const [code, setCode] = useState<LinkCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // while a code is showing, poll so the card flips to "Connected" right after the student sends it
  useEffect(() => {
    if (!code || data?.linked) return;
    const t = setInterval(() => void reload(), 4000);
    return () => clearInterval(t);
  }, [code, data?.linked, reload]);
  useEffect(() => {
    if (data?.linked) setCode(null);
  }, [data?.linked]);

  if (loading && !data) return <Card><CardContent className="pt-5"><LoadingBlock /></CardContent></Card>;
  if (!data?.enabled) return null;

  const getCode = async () => {
    setBusy(true);
    setError(null);
    try {
      setCode(await api<LinkCode>('/whatsapp/link-code', { method: 'POST' }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not get a code');
    } finally {
      setBusy(false);
    }
  };
  const disconnect = async () => {
    setBusy(true);
    await api('/whatsapp', { method: 'DELETE' }).finally(() => setBusy(false));
    void reload();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-success" aria-hidden /> Tutor on WhatsApp
          {data.linked && <Badge variant="success">Connected</Badge>}
        </CardTitle>
        <CardDescription>Ask your teacher’s AI tutor from WhatsApp, with the same past papers and notes.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {data.linked ? (
          <>
            <p>
              Linked number: <span className="font-medium">{data.phone}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {data.chatLink && (
                <Button size="sm" asChild>
                  <a href={data.chatLink} target="_blank" rel="noreferrer">Open chat</a>
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={disconnect} disabled={busy}>Disconnect</Button>
            </div>
          </>
        ) : code ? (
          <>
            <p>
              Send this code to <span className="font-medium">{code.botNumber}</span> on WhatsApp:
            </p>
            <p className="text-center font-mono text-2xl font-semibold tracking-[0.3em] text-navy" aria-live="polite">{code.code}</p>
            {code.chatLink && (
              <Button asChild>
                <a href={code.chatLink} target="_blank" rel="noreferrer">Open WhatsApp with the code</a>
              </Button>
            )}
            <p className="text-xs text-muted">The code works once and expires in 10 minutes. This card updates when you’re connected.</p>
          </>
        ) : (
          <Button onClick={getCode} disabled={busy}>Connect WhatsApp</Button>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </CardContent>
    </Card>
  );
}
