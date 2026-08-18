'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input } from '@/components/ui';

/**
 * The admin's answer to an organizer who asked for an event to be erased.
 *
 * Approving destroys tickets, orders and ledger rows, so it asks once — the
 * confirmation names what goes and cannot be dismissed by the reflex that
 * closes a browser dialog. Declining is reversible enough to be one press.
 */
export function DeletionRequestActions({
  requestId,
  eventTitle,
  /** Where to land after the event stops existing; stay put when omitted. */
  redirectTo,
}: {
  requestId: string;
  eventTitle: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'approve' | 'decline' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: 'approve' | 'decline') {
    if (busy) return;
    setBusy(action);
    setError(null);

    try {
      const res = await fetch(`/api/admin/deletion-requests/${requestId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? 'Could not apply that decision.');

      setNotes('');
      setConfirming(false);
      // An approved request takes its event with it, so the detail URL it was
      // opened from is gone. Replace it rather than leaving Back pointing at a
      // record that no longer exists.
      if (action === 'approve' && redirectTo) router.replace(redirectTo);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not apply that decision.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <Input
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        placeholder="Notes for the organizer (optional)"
        className="w-full py-1 text-sm sm:max-w-72"
        aria-label="Deletion request notes"
      />

      {confirming ? (
        <>
          <p className="text-sm text-body">
            Erase <span className="font-semibold text-ink">{eventTitle}</span> with every ticket,
            order and ledger entry behind it? This cannot be undone.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:contents">
            <Button
              variant="secondary"
              size="sm"
              className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
              disabled={busy !== null}
              onClick={() => run('approve')}
            >
              {busy === 'approve' ? 'Deleting…' : 'Yes, delete it'}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => setConfirming(false)}
            >
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:contents">
          <Button
            variant="secondary"
            size="sm"
            className="border-red-300 text-red-600 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
            disabled={busy !== null}
            onClick={() => setConfirming(true)}
          >
            Approve deletion
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy !== null}
            onClick={() => run('decline')}
          >
            {busy === 'decline' ? '…' : 'Decline'}
          </Button>
        </div>
      )}

      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
    </div>
  );
}
