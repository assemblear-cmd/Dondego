'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Field, Input } from '@/components/ui';
import { formatMoney } from '@/lib/money';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

export function PayoutRequestButton({
  eventId,
  availableClp,
  locale,
}: {
  eventId: string;
  availableClp: number;
  locale: Locale;
}) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).payoutRequest;
  const [amount, setAmount] = useState(String(availableClp));
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/organizer/payouts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId, amountClp: Number(amount), notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.requestFailed);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.requestFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={request} className="space-y-3">
      <p className="text-sm text-body">
        {t.available} <span className="font-bold text-ink">{formatMoney(availableClp)}</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.amount}>
          <Input
            type="number"
            min={1}
            max={availableClp}
            step={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </Field>
        <Field label={t.notes}>
          <Input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t.notesPlaceholder}
          />
        </Field>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <Button type="submit" variant="primary" disabled={busy}>
        {busy ? t.requesting : t.request}
      </Button>
    </form>
  );
}

export function CancelPayoutButton({ payoutId, locale }: { payoutId: string; locale: Locale }) {
  const router = useRouter();
  const t = getOrganizerCopy(locale).payoutRequest;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/organizer/payouts/${payoutId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.cancelFailed);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.cancelFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      {error && <span className="text-xs text-red-600 dark:text-red-400">{error}</span>}
      <Button variant="secondary" size="sm" disabled={busy} onClick={cancel}>
        {busy ? t.cancelling : t.cancel}
      </Button>
    </span>
  );
}
