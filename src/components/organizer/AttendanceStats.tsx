'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

type Scope = 'registrations' | 'checked-in';

interface Attendee {
  id: string;
  name: string;
  email: string;
  checkedIn: boolean;
}

/**
 * The two overview tiles and the attendee list behind them.
 *
 * The app makes both counters tappable and opens a paged dialog of who
 * registered and who came through the door; that list already exists on the
 * API (`/api/v1/organizer/events/<id>/attendees`), so the web tiles open it
 * too instead of being numbers you can only look at.
 */
export function AttendanceStats({
  eventId,
  locale,
  registrationsLabel,
  checkedInLabel,
  registrations,
  checkedIn,
}: {
  eventId: string;
  locale: Locale;
  registrationsLabel: string;
  checkedInLabel: string;
  registrations: number;
  checkedIn: number;
}) {
  const t = getOrganizerCopy(locale).attendance;
  const [scope, setScope] = useState<Scope | null>(null);
  const [attendees, setAttendees] = useState<Attendee[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (target: Scope, nextPage: number) => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/v1/organizer/events/${eventId}/attendees?scope=${target}&page=${nextPage}`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? t.failed);
        setAttendees((prev) =>
          nextPage === 1 ? (data.attendees ?? []) : [...prev, ...(data.attendees ?? [])]
        );
        setTotal(data.total ?? 0);
        setPage(data.page ?? nextPage);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.failed);
      } finally {
        setLoading(false);
      }
    },
    [eventId, t.failed]
  );

  function open(target: Scope) {
    setScope(target);
    setAttendees([]);
    setTotal(0);
    setPage(0);
    void load(target, 1);
  }

  const close = useCallback(() => setScope(null), []);

  useEffect(() => {
    if (!scope) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [scope, close]);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <StatTile
          label={registrationsLabel}
          value={registrations}
          onClick={() => open('registrations')}
        />
        <StatTile label={checkedInLabel} value={checkedIn} onClick={() => open('checked-in')} />
      </div>

      {scope && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={scope === 'registrations' ? t.registrationsTitle : t.checkedInTitle}
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
        >
          <div className="flex max-h-[85vh] w-full flex-col rounded-t-2xl bg-card p-4 shadow-card sm:max-w-md sm:rounded-2xl">
            <div className="flex items-center justify-between gap-3 pb-3">
              <p className="text-lg font-bold text-ink">
                {scope === 'registrations' ? t.registrationsTitle : t.checkedInTitle}
              </p>
              <button
                type="button"
                onClick={close}
                className="rounded-md px-3 py-1.5 text-sm font-semibold text-coral"
              >
                {t.close}
              </button>
            </div>

            <div className="flex items-center justify-between border-b border-ink/10 pb-2 text-xs font-bold uppercase tracking-wide text-muted">
              <span>{t.attendee}</span>
              {scope === 'registrations' && <span>{t.checkInStatus}</span>}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {error && attendees.length === 0 ? (
                <div className="py-6 text-center">
                  <p className="text-sm text-coral">{error}</p>
                  <button
                    type="button"
                    onClick={() => void load(scope, 1)}
                    className="mt-2 text-sm font-semibold text-coral"
                  >
                    {t.retry}
                  </button>
                </div>
              ) : attendees.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">
                  {loading ? t.loading : t.empty}
                </p>
              ) : (
                <>
                  <ul className="divide-y divide-ink/5">
                    {attendees.map((attendee) => (
                      <li key={attendee.id} className="flex items-center gap-3 py-2.5">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-ink">
                            {attendee.name}
                          </span>
                          <span className="block truncate text-xs text-muted">
                            {attendee.email}
                          </span>
                        </span>
                        {scope === 'registrations' && (
                          <span
                            aria-label={attendee.checkedIn ? t.checkedInYes : t.checkedInNo}
                            className={`text-sm font-bold ${
                              attendee.checkedIn ? 'text-success' : 'text-muted'
                            }`}
                          >
                            {attendee.checkedIn ? '✓' : '✕'}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                  {attendees.length < total && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => void load(scope, page + 1)}
                      className="w-full py-3 text-sm font-semibold text-coral disabled:opacity-50"
                    >
                      {loading ? t.loading : t.loadMore}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StatTile({
  label,
  value,
  onClick,
}: {
  label: string;
  value: number;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="text-left">
      <Card className="p-4 transition hover:border-coral/40">
        <p className="text-2xl font-extrabold text-ink">{value}</p>
        <p className="text-xs text-muted">{label}</p>
      </Card>
    </button>
  );
}
