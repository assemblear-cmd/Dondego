'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Textarea } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

/**
 * "Delete event" — one button, two endings, picked by what is attached.
 *
 * An event nobody has bought into is only a listing, so it goes on the spot;
 * the confirmation is inline rather than a window.confirm, since it names the
 * event and cannot be dismissed by the reflex that closes a browser dialog.
 * An event with tickets, orders or ledger rows behind it is an accounting
 * record, so the same press files a request and an admin decides — the
 * organizer is not left staring at a dead end.
 *
 * `deletable` only decides which of the two the button *promises*; the API
 * re-checks and may file a request anyway if a sale landed in between, which is
 * why the outcome comes back in the response rather than being assumed here.
 */
export function DeleteEventButton({
  eventId,
  title,
  locale,
  deletable,
}: {
  eventId: string;
  title: string;
  locale: Locale;
  deletable: boolean;
}) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).form;
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const failure = deletable ? t.deleteFailed : t.requestDeleteFailed;

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);

    try {
      const res = await fetch(`/api/organizer/events/${eventId}/deletion-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? failure);

      if (data.outcome === 'deleted') {
        // The event page goes away with the event: replace it in history so
        // Back does not land on a 404, and re-read the list from the server.
        router.replace('/organizer/events');
        router.refresh();
        return;
      }

      setSent(true);
      setConfirming(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
      setConfirming(false);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return <p className="text-sm font-semibold text-ink">{t.deletionRequested}</p>;
  }

  const dangerClasses =
    'border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950';

  // Asking an admin is not destructive on its own, so it goes straight through
  // without the extra confirmation an immediate delete has to earn.
  if (!deletable) {
    return (
      <div className="space-y-2">
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={2}
          maxLength={1000}
          placeholder={t.deletionReason}
          aria-label={t.deletionReason}
        />
        <Button
          onClick={submit}
          disabled={busy}
          variant="secondary"
          size="sm"
          className={dangerClasses}
        >
          {busy ? t.requestingDeletion : t.requestDeletion}
        </Button>
        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    );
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
            onClick={submit}
            disabled={busy}
            variant="secondary"
            size="sm"
            className={dangerClasses}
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
          className={dangerClasses}
        >
          {t.deleteEvent}
        </Button>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
