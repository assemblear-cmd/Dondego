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
 * Both endings stay folded behind the button and only unfold once pressed:
 * the console shows a row of actions, not a wall of warnings, and `hint`
 * explains which of the two ending the press is about to take.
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
  hint,
}: {
  eventId: string;
  title: string;
  locale: Locale;
  deletable: boolean;
  hint?: string;
}) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).form;
  const [open, setOpen] = useState(false);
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
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return <p className="text-sm font-semibold text-ink">{t.deletionRequested}</p>;
  }

  const dangerClasses =
    'border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950';

  if (!open) {
    return (
      <div className="flex items-center gap-3">
        {error && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
        <Button
          onClick={() => setOpen(true)}
          variant="secondary"
          size="sm"
          className={dangerClasses}
        >
          {deletable ? t.deleteEvent : t.requestDeletion}
        </Button>
      </div>
    );
  }

  // Unfolded, the panel takes a line of its own so the action row above it
  // keeps its shape.
  return (
    <div className="w-full space-y-2 rounded border border-red-300 p-3 dark:border-red-800">
      {hint && <p className="text-sm text-muted">{hint}</p>}

      {deletable ? (
        <p className="text-sm text-body">
          {t.confirmDeleteBefore}
          <span className="font-semibold text-ink">{title}</span>
          {t.confirmDeleteAfter}
        </p>
      ) : (
        <Textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={2}
          maxLength={1000}
          placeholder={t.deletionReason}
          aria-label={t.deletionReason}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          onClick={submit}
          disabled={busy}
          variant="secondary"
          size="sm"
          className={dangerClasses}
        >
          {deletable
            ? busy
              ? t.deleting
              : t.confirmDelete
            : busy
              ? t.requestingDeletion
              : t.requestDeletion}
        </Button>
        <Button onClick={() => setOpen(false)} disabled={busy} variant="ghost" size="sm">
          {t.cancel}
        </Button>
      </div>

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
