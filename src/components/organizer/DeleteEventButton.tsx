'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

// Deleting an event is irreversible and sits next to everyday actions, so the
// button asks once before it does anything. The confirmation is inline rather
// than a window.confirm: it names the event, and it cannot be dismissed by
// reflex the way a browser dialog can.
export function DeleteEventButton({
  eventId,
  title,
  locale,
}: {
  eventId: string;
  title: string;
  locale: Locale;
}) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).form;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/organizer/events/${eventId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.deleteFailed);
      // The event page goes away with the event: replace it in history so Back
      // does not land on a 404, and re-read the list from the server.
      router.replace('/organizer/events');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.deleteFailed);
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <div className="space-y-2">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-body">
            {t.confirmDeleteBefore}
            <span className="font-semibold text-ink">{title}</span>
            {t.confirmDeleteAfter}
          </p>
          <Button
            onClick={remove}
            disabled={busy}
            variant="secondary"
            size="sm"
            className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
          >
            {busy ? t.deleting : t.confirmDelete}
          </Button>
          <Button onClick={() => setConfirming(false)} disabled={busy} variant="ghost" size="sm">
            {t.cancel}
          </Button>
        </div>
      ) : (
        <Button
          onClick={() => setConfirming(true)}
          variant="secondary"
          size="sm"
          className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
        >
          {t.deleteEvent}
        </Button>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
