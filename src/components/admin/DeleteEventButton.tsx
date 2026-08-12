'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';

export function DeleteEventButton({ eventId, title }: { eventId: string; title: string }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function cancel() {
    setConfirming(false);
    setError(null);
  }

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const response = await fetch(`/api/admin/events/${eventId}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? 'Could not delete the event.');

      // Replace the detail URL so Back does not lead to a record that no longer
      // exists, then force the server-rendered list to be read from the DB.
      router.replace('/admin/events?filter=all');
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not delete the event.');
      setBusy(false);
    }
  }

  if (!confirming) {
    return (
      <Button
        variant="secondary"
        size="sm"
        className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
        onClick={() => setConfirming(true)}
      >
        Delete event
      </Button>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-body">
        Delete <span className="font-semibold text-ink">{title}</span> and all its history? This
        cannot be undone.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          variant="secondary"
          size="sm"
          className="w-full border-red-300 text-red-600 hover:bg-red-50 sm:w-auto dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
          disabled={busy}
          onClick={remove}
        >
          {busy ? 'Deleting…' : 'Delete event'}
        </Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={cancel}>
          Cancel
        </Button>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
