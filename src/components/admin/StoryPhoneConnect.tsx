'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

/** Opens the phone's app with the key filled in. Naming the package keeps it from any other app. */
const connectLink = (token: string) =>
  `intent://connect?token=${token}#Intent;scheme=dondego-stories;package=cl.dondego.stories;end`;

export function StoryPhoneConnect({ connected }: { connected: boolean }) {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/story-phone', { method });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Could not reach the server.');
      setToken(data.token ?? null);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => send('POST')} disabled={busy}>
          {connected ? 'Connect another phone' : 'Connect a phone'}
        </Button>
        {connected && (
          <Button variant="secondary" onClick={() => send('DELETE')} disabled={busy}>
            Disconnect
          </Button>
        )}
      </div>
      {token && (
        <div className="space-y-2 text-sm text-body">
          <p>
            On the phone, <a className="font-semibold underline" href={connectLink(token)}>open it in the app</a>.
            From another device, copy this key into the app. It is shown only now.
          </p>
          <code className="block break-all rounded-lg bg-surface p-3 text-ink">{token}</code>
        </div>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
