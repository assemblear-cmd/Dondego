'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { Button, Card, DateTimePicker, Field, Input } from '@/components/ui';
import { TILE_GRID_CLASS, planTiles } from '@/components/shows/tileLayout';
import { formatDateTime } from '@/lib/format';
import { formatMoney } from '@/lib/money';
import type { BoardPlacement, BoardSlot } from '@/lib/promotion/board';
import type { Dictionary, Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { generalStatusLabel } from '@/lib/event-status';

// The homepage mosaic as a booking board. It draws the real grid — same spans,
// same order — but as bare outlines rather than posters: what an admin needs to
// see here is which position is free, not what the artwork looks like. Picking
// a slot opens the scheduler under the grid: paste the link to an event, give
// it a window, and the tile carries that event for exactly that window.

type LookupState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'found'; title: string; venue: string; published: boolean };

/** `Date` → the picker's local `YYYY-MM-DDTHH:mm`. */
function toPickerValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

/** The picker's local value → the UTC instant the API stores. */
function toIso(pickerValue: string): string | null {
  if (!pickerValue) return null;
  const date = new Date(pickerValue);
  return isNaN(date.getTime()) ? null : date.toISOString();
}

function defaultWindow(): { start: string; end: string } {
  const start = new Date();
  start.setMinutes(0, 0, 0);
  start.setHours(start.getHours() + 1);
  const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  return { start: toPickerValue(start), end: toPickerValue(end) };
}

export function HomepageTileBoard({
  slots,
  locale,
  copy: t,
}: {
  slots: BoardSlot[];
  locale: Locale;
  copy: Dictionary['admin']['board'];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<number | null>(null);
  const [eventRef, setEventRef] = useState('');
  const [lookup, setLookup] = useState<LookupState>({ kind: 'idle' });
  const [schedule, setSchedule] = useState(defaultWindow);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);

  const placements = planTiles(slots.length);
  const slot = selected === null ? null : (slots.find((s) => s.position === selected) ?? null);

  // Resolve the pasted link as it is typed, so the admin reads the event's name
  // before scheduling it rather than after.
  useEffect(() => {
    const ref = eventRef.trim();
    if (!ref) {
      setLookup({ kind: 'idle' });
      return;
    }
    setLookup({ kind: 'loading' });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/admin/promotions/event-lookup?ref=${encodeURIComponent(ref)}`,
          { signal: controller.signal }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? t.lookupFailed);
        setLookup({
          kind: 'found',
          title: data.title,
          venue: data.venue,
          published: data.published,
        });
      } catch (err) {
        if (controller.signal.aborted) return;
        setLookup({ kind: 'error', message: err instanceof Error ? err.message : t.lookupFailed });
      }
    }, 400);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [eventRef, t]);

  function openSlot(position: number) {
    setSelected((current) => (current === position ? null : position));
    setEventRef('');
    setLookup({ kind: 'idle' });
    setSchedule(defaultWindow());
    setError(null);
    // The editor sits under a tall grid; bring it into view.
    requestAnimationFrame(() => editorRef.current?.scrollIntoView({ block: 'nearest' }));
  }

  async function book() {
    if (!slot) return;
    const startAt = toIso(schedule.start);
    const endAt = toIso(schedule.end);
    if (!startAt || !endAt) {
      setError(t.needsWindow);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/promotions/placements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ position: slot.position, eventRef, startAt, endAt }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.scheduleFailed);
      setEventRef('');
      setLookup({ kind: 'idle' });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.scheduleFailed);
    } finally {
      setBusy(false);
    }
  }

  async function remove(placement: BoardPlacement) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/promotions/placements/${placement.id}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.removeFailed);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.removeFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">{t.title}</h2>
        <p className="text-sm text-muted">{t.intro}</p>
      </div>

      <div className={TILE_GRID_CLASS}>
        {slots.map((boardSlot, i) => {
          const { className: span, prominent } = placements[i];
          const live = boardSlot.placements.find((placement) => placement.live) ?? null;
          const queued = boardSlot.placements.filter((placement) => !placement.live).length;
          const bookable = boardSlot.tileId !== null;
          const isSelected = selected === boardSlot.position;

          return (
            <button
              key={boardSlot.position}
              type="button"
              disabled={!bookable}
              onClick={() => openSlot(boardSlot.position)}
              aria-pressed={isSelected}
              title={bookable ? boardSlot.name : fill(t.notForSale, { name: boardSlot.name })}
              className={clsx(
                span,
                'group relative flex flex-col items-center justify-center gap-1 overflow-hidden border border-dashed p-2 text-center transition',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral',
                isSelected
                  ? 'border-solid border-coral bg-coral/10'
                  : 'border-ink/25 hover:border-coral hover:bg-coral/5',
                !bookable && 'cursor-not-allowed border-ink/10 bg-ink/[0.03] hover:border-ink/10'
              )}
            >
              <span
                className={clsx(
                  'font-serif font-bold leading-none text-ink/35',
                  prominent ? 'text-3xl' : 'text-xl'
                )}
              >
                {boardSlot.position}
              </span>

              {live ? (
                <>
                  <span className="line-clamp-2 text-xs font-semibold text-ink">
                    {live.eventTitle}
                  </span>
                  <span className="bg-coral px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                    {t.live}
                  </span>
                </>
              ) : (
                <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                  {bookable ? t.empty : t.notForSaleShort}
                </span>
              )}

              {queued > 0 && (
                <span className="text-[10px] text-muted">{fill(t.queued, { count: queued })}</span>
              )}
            </button>
          );
        })}
      </div>

      <div ref={editorRef}>
        {slot && (
          <Card className="space-y-4 p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-bold text-ink">
                {fill(t.position, { position: slot.position, name: slot.name })}
              </h3>
              <div className="flex items-center gap-3 text-xs text-muted">
                {slot.hourlyPriceClp !== null && (
                  <span>{fill(t.listPrice, { amount: formatMoney(slot.hourlyPriceClp) })}</span>
                )}
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="font-semibold text-coral hover:underline"
                >
                  {t.close}
                </button>
              </div>
            </div>

            {slot.placements.length > 0 && (
              <ul className="space-y-2">
                {slot.placements.map((placement) => (
                  <li
                    key={placement.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-black/10 p-3 text-sm dark:border-white/10"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink">
                        {placement.eventTitle}
                        {placement.live && (
                          <span className="ml-2 bg-coral px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            {t.live}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted">
                        {formatDateTime(placement.startAt, locale)} →{' '}
                        {formatDateTime(placement.endAt, locale)} ·{' '}
                        {generalStatusLabel(placement.status, locale) ?? placement.status}
                        {placement.paid ? ` · ${t.paidPlacement}` : ''}
                      </p>
                    </div>
                    {placement.paid ? (
                      <span className="text-xs text-muted">{t.unbookViaModeration}</span>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={() => remove(placement)}
                      >
                        {t.remove}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-4 border-t border-black/10 pt-4 dark:border-white/10">
              <Field label={t.eventLink} hint={t.eventLinkHint}>
                <Input
                  value={eventRef}
                  onChange={(e) => setEventRef(e.target.value)}
                  placeholder={t.eventLinkPlaceholder}
                  autoComplete="off"
                />
              </Field>

              {lookup.kind === 'loading' && <p className="text-xs text-muted">{t.lookingUp}</p>}
              {lookup.kind === 'error' && (
                <p className="text-xs text-red-600 dark:text-red-400">{lookup.message}</p>
              )}
              {lookup.kind === 'found' && (
                <p className="text-xs text-body">
                  <span className="font-semibold text-ink">{lookup.title}</span>
                  {lookup.venue ? ` · ${lookup.venue}` : ''}
                  {!lookup.published && (
                    <span className="ml-2 text-red-600 dark:text-red-400">
                      {t.notPublished}
                    </span>
                  )}
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <DateTimePicker
                  label={t.starts}
                  locale={locale}
                  value={schedule.start}
                  onChange={(value) => setSchedule((prev) => ({ ...prev, start: value }))}
                  disabled={busy}
                />
                <DateTimePicker
                  label={t.ends}
                  locale={locale}
                  value={schedule.end}
                  onChange={(value) => setSchedule((prev) => ({ ...prev, end: value }))}
                  minDate={schedule.start.slice(0, 10) || undefined}
                  disabled={busy}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  disabled={busy || lookup.kind !== 'found' || !lookup.published}
                  onClick={book}
                >
                  {busy ? t.saving : t.schedule}
                </Button>
                {error && <span className="text-sm text-red-600 dark:text-red-400">{error}</span>}
              </div>
            </div>
          </Card>
        )}
      </div>
    </section>
  );
}
