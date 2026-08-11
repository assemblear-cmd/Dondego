'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Field, Input } from '@/components/ui';
import type { Dictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';

// Admin moderation controls. Which buttons show depends on the current
// status; the server re-validates every transition.

type ModerationCopy = Dictionary['admin']['moderation'];

// Which transitions a status allows is product logic, so it stays here as
// action names; only the button wording comes from the dictionary.
const ACTIONS_BY_STATUS: Record<string, string[]> = {
  SUBMITTED: ['approve', 'reject', 'archive'],
  IN_REVIEW: ['approve', 'reject', 'archive'],
  APPROVED: ['approve', 'reject'],
  PUBLISHED: ['complete', 'archive'],
  REJECTED: ['archive'],
  DRAFT: ['archive'],
};

function actionLabel(action: string, t: ModerationCopy): string {
  switch (action) {
    case 'approve':
      return t.publish;
    case 'reject':
      return t.reject;
    case 'archive':
      return t.archive;
    case 'complete':
      return t.complete;
    default:
      return action;
  }
}

export function ModerationActions({
  eventId,
  status,
  copy: t,
}: {
  eventId: string;
  status: string;
  copy: ModerationCopy;
}) {
  const router = useRouter();
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actions = ACTIONS_BY_STATUS[status] ?? [];

  async function run(action: string) {
    if (action === 'reject' && !notes.trim()) {
      setError(t.rejectNeedsNotes);
      return;
    }
    setBusy(action);
    setError(null);
    try {
      const res = await fetch(`/api/admin/events/${eventId}/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.actionFailed);
      setNotes('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.actionFailed);
    } finally {
      setBusy(null);
    }
  }

  if (actions.length === 0) {
    return <Card className="p-4 text-sm text-muted">{fill(t.noActions, { status })}</Card>;
  }

  return (
    <Card className="space-y-3 p-5">
      <Field label={t.notes}>
        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={t.notesPlaceholder}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        {actions.map((action) => (
          <Button
            key={action}
            variant={action === 'reject' || action === 'archive' ? 'secondary' : 'primary'}
            size="sm"
            disabled={busy !== null}
            onClick={() => run(action)}
          >
            {busy === action ? t.working : actionLabel(action, t)}
          </Button>
        ))}
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </Card>
  );
}
