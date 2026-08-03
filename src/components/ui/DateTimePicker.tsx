'use client';

import clsx from 'clsx';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { defaultLocale, type Locale } from '@/i18n/config';
import { splitDateTimeInput } from '@/lib/date-time-input';

const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

/** Minutes between the offered time slots. */
const SLOT_MINUTES = 15;

const COPY: Record<Locale, { placeholder: string; date: string; time: string; clear: string; prev: string; next: string }> = {
  es: {
    placeholder: 'Elegir fecha y hora',
    date: 'Fecha',
    time: 'Hora',
    clear: 'Borrar',
    prev: 'Mes anterior',
    next: 'Mes siguiente',
  },
  en: {
    placeholder: 'Pick date and time',
    date: 'Date',
    time: 'Time',
    clear: 'Clear',
    prev: 'Previous month',
    next: 'Next month',
  },
};

export interface DateTimePickerProps {
  label: string;
  /** `YYYY-MM-DDTHH:mm`, or an empty string when nothing is chosen yet. */
  value: string;
  onChange: (value: string) => void;
  locale?: Locale;
  /** Earliest selectable day, as `YYYY-MM-DD`. */
  minDate?: string;
  id?: string;
  disabled?: boolean;
}

function localeTag(locale: Locale): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function dateKey(year: number, month: number, day: number): string {
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function parseDateKey(key: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]) - 1, day: Number(match[3]) };
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** Monday-first index of the 1st of the month. */
function leadingBlanks(year: number, month: number): number {
  return (new Date(year, month, 1).getDay() + 6) % 7;
}

function todayKey(): string {
  const now = new Date();
  return dateKey(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * A single control for picking a date and then a time, the way flight booking
 * does it: one popover holding a month calendar next to a list of time slots,
 * instead of four separate date/time inputs.
 */
export function DateTimePicker({
  label,
  value,
  onChange,
  locale = defaultLocale,
  minDate,
  id,
  disabled = false,
}: DateTimePickerProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const tag = localeTag(locale);
  const copy = COPY[locale] ?? COPY.es;

  const { date: selectedDate, time: selectedTime } = splitDateTimeInput(value);

  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => {
    const parsed = parseDateKey(selectedDate) ?? parseDateKey(minDate ?? '') ?? null;
    const now = new Date();
    return parsed
      ? { year: parsed.year, month: parsed.month }
      : { year: now.getFullYear(), month: now.getMonth() };
  });
  // Day the keyboard is on; also the day the time list applies to.
  const [focusedDay, setFocusedDay] = useState(selectedDate || todayKey());

  const rootRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const timeListRef = useRef<HTMLDivElement>(null);
  const shouldFocusDay = useRef(false);

  const weekdays = useMemo(() => {
    // 2024-01-01 was a Monday, so this walks Monday…Sunday.
    const fmt = new Intl.DateTimeFormat(tag, { weekday: 'short' });
    return Array.from({ length: 7 }, (_, i) =>
      fmt.format(new Date(2024, 0, 1 + i)).replace(/\.$/, '')
    );
  }, [tag]);

  const monthLabel = useMemo(() => {
    const text = new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric' }).format(
      new Date(cursor.year, cursor.month, 1)
    );
    return text.charAt(0).toLocaleUpperCase(tag) + text.slice(1);
  }, [cursor, tag]);

  const slots = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(tag, { hour: 'numeric', minute: '2-digit' });
    const out: { value: string; label: string }[] = [];
    for (let minutes = 0; minutes < 24 * 60; minutes += SLOT_MINUTES) {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      out.push({ value: `${pad(h)}:${pad(m)}`, label: fmt.format(new Date(2024, 0, 1, h, m)) });
    }
    return out;
  }, [tag]);

  const triggerLabel = useMemo(() => {
    if (!selectedDate) return copy.placeholder;
    const parsed = parseDateKey(selectedDate);
    if (!parsed) return copy.placeholder;
    const day = new Intl.DateTimeFormat(tag, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
      .format(new Date(parsed.year, parsed.month, parsed.day))
      .replace(/\.,/g, ',');
    if (!selectedTime) return day;
    const [h, m] = selectedTime.split(':').map(Number);
    const time = new Intl.DateTimeFormat(tag, { hour: 'numeric', minute: '2-digit' }).format(
      new Date(parsed.year, parsed.month, parsed.day, h, m)
    );
    return `${day} · ${time}`;
  }, [copy.placeholder, selectedDate, selectedTime, tag]);

  // Close on outside click or Escape.
  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: MouseEvent | TouchEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Bring the chosen slot into view so the list does not open at midnight.
  useEffect(() => {
    if (!open) return;
    const list = timeListRef.current;
    const active = list?.querySelector<HTMLElement>('[data-active="true"]');
    if (list && active) list.scrollTop = active.offsetTop - list.clientHeight / 2;
  }, [open, selectedTime]);

  // Only steal focus after keyboard navigation, never on open or on click.
  useEffect(() => {
    if (!shouldFocusDay.current) return;
    shouldFocusDay.current = false;
    gridRef.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  }, [focusedDay]);

  function moveFocus(days: number) {
    const parsed = parseDateKey(focusedDay);
    if (!parsed) return;
    const next = new Date(parsed.year, parsed.month, parsed.day + days);
    shouldFocusDay.current = true;
    setFocusedDay(dateKey(next.getFullYear(), next.getMonth(), next.getDate()));
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  }

  function shiftMonth(delta: number) {
    const next = new Date(cursor.year, cursor.month + delta, 1);
    setCursor({ year: next.getFullYear(), month: next.getMonth() });
  }

  function onGridKeyDown(event: React.KeyboardEvent) {
    const moves: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (event.key in moves) {
      event.preventDefault();
      moveFocus(moves[event.key]);
    } else if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      shiftMonth(event.key === 'PageUp' ? -1 : 1);
    }
  }

  function pickDay(key: string) {
    setFocusedDay(key);
    // Keep the time when there is one; otherwise the list below is the next
    // step and the value stays incomplete until a slot is chosen.
    onChange(selectedTime ? `${key}T${selectedTime}` : '');
  }

  function pickTime(time: string) {
    const day = selectedDate || focusedDay;
    onChange(`${day}T${time}`);
    setOpen(false);
  }

  const min = minDate && parseDateKey(minDate) ? minDate : null;
  const today = todayKey();
  const blanks = leadingBlanks(cursor.year, cursor.month);
  const total = daysInMonth(cursor.year, cursor.month);

  return (
    <div className="space-y-1.5" ref={rootRef}>
      <label htmlFor={fieldId} className="block text-sm font-semibold text-ink">
        {label}
      </label>

      <div className="relative">
        <button
          type="button"
          id={fieldId}
          disabled={disabled}
          onClick={() => setOpen((prev) => !prev)}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={clsx(
            'flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-sm transition',
            'border-ink/15 bg-card text-ink hover:border-ink/30 focus:border-coral focus:outline-none focus:ring-2 focus:ring-coral/30',
            disabled && 'cursor-not-allowed opacity-60',
            !selectedDate && 'text-muted'
          )}
        >
          <span className="truncate">{triggerLabel}</span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden
            className="shrink-0 text-muted"
          >
            <rect x="3" y="5" width="18" height="16" rx="2" />
            <path d="M3 10h18M8 3v4M16 3v4" />
          </svg>
        </button>

        {open && (
          <div
            role="dialog"
            aria-label={label}
            className="absolute left-0 z-50 mt-2 flex w-[19rem] max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-lg border border-ink/15 bg-card p-3 shadow-xl sm:w-[24rem] sm:flex-row"
          >
            {/* Step 1 — the month */}
            <div className="sm:flex-1">
              <div className="mb-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label={copy.prev}
                  onClick={() => shiftMonth(-1)}
                  className="grid h-7 w-7 place-items-center rounded text-ink hover:bg-ink/10"
                >
                  ‹
                </button>
                <span className="text-sm font-semibold text-ink">{monthLabel}</span>
                <button
                  type="button"
                  aria-label={copy.next}
                  onClick={() => shiftMonth(1)}
                  className="grid h-7 w-7 place-items-center rounded text-ink hover:bg-ink/10"
                >
                  ›
                </button>
              </div>

              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-bold uppercase text-muted">
                {weekdays.map((weekday) => (
                  <span key={weekday} className="py-1">
                    {weekday}
                  </span>
                ))}
              </div>

              {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role */}
              <div
                ref={gridRef}
                role="grid"
                aria-label={copy.date}
                onKeyDown={onGridKeyDown}
                className="grid grid-cols-7 gap-0.5"
              >
                {Array.from({ length: blanks }, (_, i) => (
                  <span key={`blank-${i}`} />
                ))}
                {Array.from({ length: total }, (_, i) => {
                  const key = dateKey(cursor.year, cursor.month, i + 1);
                  const isSelected = key === selectedDate;
                  const isDisabled = !!min && key < min;

                  return (
                    <button
                      key={key}
                      type="button"
                      role="gridcell"
                      disabled={isDisabled}
                      aria-selected={isSelected}
                      tabIndex={key === focusedDay ? 0 : -1}
                      onClick={() => pickDay(key)}
                      className={clsx(
                        'h-8 rounded text-sm tabular-nums transition',
                        isDisabled && 'cursor-not-allowed text-muted/40',
                        !isDisabled && !isSelected && 'text-ink hover:bg-ink/10',
                        isSelected && 'bg-coral font-bold text-white',
                        !isSelected && key === today && 'font-bold text-coral'
                      )}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2 — the time */}
            <div className="flex min-w-0 flex-col sm:w-28">
              <span className="mb-2 block text-[10px] font-bold uppercase tracking-wide text-muted">
                {copy.time}
              </span>
              <div
                ref={timeListRef}
                className="max-h-40 overflow-y-auto rounded border border-ink/10 sm:max-h-[15.5rem]"
              >
                {slots.map((slot) => {
                  const isActive = slot.value === selectedTime;
                  return (
                    <button
                      key={slot.value}
                      type="button"
                      data-active={isActive}
                      onClick={() => pickTime(slot.value)}
                      className={clsx(
                        'block w-full px-2 py-1.5 text-left text-sm tabular-nums transition',
                        isActive ? 'bg-coral font-bold text-white' : 'text-ink hover:bg-ink/10'
                      )}
                    >
                      {slot.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
                className="mt-2 text-xs font-semibold text-coral hover:underline"
              >
                {copy.clear}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
