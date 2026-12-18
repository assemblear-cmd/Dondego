'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';
import type { Locale } from '@/i18n/config';
import { isDateKey } from '@/lib/weekend';

type HeaderCalendarPickerProps = {
  buttonClassName?: string;
  className?: string;
  label: string;
  locale: Locale;
  /**
   * Which edge the panel hangs from on wide screens. A button sitting at the
   * left of the page needs the panel to open rightwards, or it opens off the
   * side of the screen; one in the middle hangs it centred under itself.
   */
  panelAlign?: 'left' | 'right' | 'center';
  showLabel?: boolean;
};

type CalendarCell = {
  day: number;
  inMonth: boolean;
  isToday: boolean;
  /** A day that has already gone: the grid keeps its square but prints nothing. */
  isPast: boolean;
  key: string;
};

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<Locale, string> = { es: 'es-CL', en: 'en-US' };

const COPY: Record<
  Locale,
  {
    apply: string;
    nextMonth: string;
    previousMonth: string;
    weekdays: string[];
  }
> = {
  es: {
    apply: 'Aplicar',
    nextMonth: 'Mes siguiente',
    previousMonth: 'Mes anterior',
    weekdays: ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'],
  },
  en: {
    apply: 'Apply',
    nextMonth: 'Next month',
    previousMonth: 'Previous month',
    weekdays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
  },
};

function CalendarIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
      <path d="M8 3v4" />
      <path d="M16 3v4" />
      <path d="M3 9h18" />
      <path d="M8 13h.01" />
      <path d="M12 13h.01" />
      <path d="M16 13h.01" />
      <path d="M8 17h.01" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function dateKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad(monthIndex + 1)}-${pad(day)}`;
}

function keyFromDate(date: Date): string {
  return dateKey(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

function santiagoTodayKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    day: '2-digit',
    month: '2-digit',
    timeZone: DISPLAY_TZ,
    year: 'numeric',
  }).format(new Date());
}

function keyFromPath(pathname: string | null): string | null {
  const match = pathname?.match(/^\/calendario\/(\d{4}-\d{2}-\d{2})(?:\/|$)/);
  return isDateKey(match?.[1]) ? match[1] : null;
}

function monthStartFromKey(key: string): Date {
  const [year, month] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, 1, 12));
}

function shiftMonth(monthStart: Date, delta: number): Date {
  return new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + delta, 1, 12));
}

function monthTitle(monthStart: Date, locale: Locale): string {
  const tag = LOCALE_TAGS[locale];
  const month = new Intl.DateTimeFormat(tag, { month: 'long', timeZone: 'UTC' }).format(monthStart);
  const year = new Intl.DateTimeFormat(tag, { timeZone: 'UTC', year: 'numeric' }).format(monthStart);
  const title = `${month} ${year}`;

  return title.charAt(0).toLocaleUpperCase(tag) + title.slice(1);
}

function dateLabel(key: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LOCALE_TAGS[locale], {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
    weekday: 'long',
    year: 'numeric',
  }).format(new Date(`${key}T12:00:00Z`));
}

function buildMonthCells(monthStart: Date, todayKey: string): CalendarCell[] {
  const year = monthStart.getUTCFullYear();
  const month = monthStart.getUTCMonth();
  const firstDay = new Date(Date.UTC(year, month, 1, 12));
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate();
  const mondayOffset = (firstDay.getUTCDay() + 6) % 7;
  const cellsCount = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;

  const cells = Array.from({ length: cellsCount }, (_, index) => {
    const date = new Date(Date.UTC(year, month, 1 - mondayOffset + index, 12));
    const key = keyFromDate(date);

    return {
      day: date.getUTCDate(),
      inMonth: date.getUTCMonth() === month,
      isToday: key === todayKey,
      // Both keys are ISO days, so comparing them as text compares the dates.
      isPast: key < todayKey,
      key,
    };
  });

  // A week nobody can pick is not a week worth a row: opening on the last day
  // of the month otherwise drew four empty lines above the single date left in
  // it. The week today falls in is the first one the panel prints.
  const firstWeek = cells.findIndex((cell) => !cell.isPast);

  return firstWeek < 0 ? [] : cells.slice(Math.floor(firstWeek / 7) * 7);
}

export function HeaderCalendarPicker({
  buttonClassName = 'grid h-10 w-10 place-items-center rounded-full text-ink transition hover:bg-surface hover:text-coral',
  className,
  label,
  locale,
  panelAlign = 'right',
  showLabel = false,
}: HeaderCalendarPickerProps) {
  const pathname = usePathname();
  const router = useRouter();
  const ref = useRef<HTMLDivElement>(null);
  const todayKey = useMemo(() => santiagoTodayKey(), []);
  const copy = COPY[locale] ?? COPY.es;
  // The calendar only ever looks forward: a day that has passed is not a day
  // this listing can show, so today is where the panel opens and the earliest
  // date it will hand back.
  const pathKey = keyFromPath(pathname) ?? todayKey;
  const openingKey = pathKey < todayKey ? todayKey : pathKey;
  const [open, setOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState(openingKey);
  const [monthStart, setMonthStart] = useState(() => monthStartFromKey(openingKey));
  const cells = useMemo(() => buildMonthCells(monthStart, todayKey), [monthStart, todayKey]);
  // The month today sits in is the first one; there is nothing behind it.
  const atFirstMonth = monthStart.getTime() <= monthStartFromKey(todayKey).getTime();

  useEffect(() => {
    if (open) return;
    setSelectedKey(openingKey);
    setMonthStart(monthStartFromKey(openingKey));
  }, [open, openingKey]);

  useEffect(() => {
    if (!open) return;

    function onDocClick(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function openPicker() {
    setSelectedKey(openingKey);
    setMonthStart(monthStartFromKey(openingKey));
    setOpen(true);
  }

  function applyDate() {
    setOpen(false);
    router.push(`/calendario/${selectedKey}`);
  }

  return (
    <div ref={ref} className={clsx('relative shrink-0', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={label}
        title={label}
        onClick={() => (open ? setOpen(false) : openPicker())}
        className={buttonClassName}
      >
        <CalendarIcon />
        {showLabel && <span>{label}</span>}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={clsx(
            // The page's own surface, not a second white of its own: card and
            // ink flip with the theme, so the panel reads as part of the sheet
            // it opens over rather than a widget dropped on top of it.
            'fixed left-3 right-3 top-16 z-50 overflow-hidden rounded-2xl border border-ink/10 bg-card p-5 text-ink shadow-[0_24px_70px_rgba(30,10,60,0.18)] dark:border-white/10 dark:shadow-[0_24px_70px_rgba(0,0,0,0.6)] sm:absolute sm:top-full sm:mt-3 sm:w-[min(calc(100vw-2rem),24rem)] sm:p-6',
            panelAlign === 'left'
              ? 'sm:left-0 sm:right-auto'
              : panelAlign === 'center'
                ? 'sm:left-1/2 sm:right-auto sm:-translate-x-1/2'
                : 'sm:left-auto sm:right-0'
          )}
        >
          <div className="grid grid-cols-[2.25rem_1fr_2.25rem] items-center">
            <button
              type="button"
              aria-label={copy.previousMonth}
              disabled={atFirstMonth}
              onClick={() => setMonthStart((month) => shiftMonth(month, -1))}
              className="grid h-9 w-9 place-items-center rounded-full text-lg text-muted transition hover:bg-ink/5 hover:text-ink disabled:pointer-events-none disabled:opacity-25 dark:hover:bg-white/10"
            >
              ←
            </button>
            {/* The editorial face the listings and the poster titles are set
                in — the month reads as a heading of this page, not as a label
                on a control. */}
            <p className="text-center font-serif text-xl font-bold leading-none text-ink sm:text-2xl">
              {monthTitle(monthStart, locale)}
            </p>
            <button
              type="button"
              aria-label={copy.nextMonth}
              onClick={() => setMonthStart((month) => shiftMonth(month, 1))}
              className="grid h-9 w-9 place-items-center rounded-full text-lg text-muted transition hover:bg-ink/5 hover:text-ink dark:hover:bg-white/10"
            >
              →
            </button>
          </div>

          {/* A hairline under the weekday initials instead of a filled block:
              the same rule the day headings draw over their categories. */}
          <div className="mt-6 grid grid-cols-7 border-b border-ink/10 pb-3 dark:border-white/10">
            {copy.weekdays.map((weekday, index) => (
              <span
                key={weekday}
                className={clsx(
                  'text-center text-[0.625rem] font-semibold uppercase tracking-[0.14em]',
                  index >= 5 ? 'text-coral' : 'text-muted'
                )}
              >
                {weekday}
              </span>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-7 gap-y-1">
            {cells.map((cell) => {
              // The days behind today keep their square so the month stays on
              // its weekday columns, and print nothing in it.
              if (cell.isPast) return <span key={cell.key} aria-hidden className="h-10" />;

              const selected = cell.key === selectedKey;

              return (
                <button
                  key={cell.key}
                  type="button"
                  aria-label={dateLabel(cell.key, locale)}
                  aria-pressed={selected}
                  aria-current={cell.isToday ? 'date' : undefined}
                  onClick={() => {
                    setSelectedKey(cell.key);
                    if (!cell.inMonth) setMonthStart(monthStartFromKey(cell.key));
                  }}
                  className={clsx(
                    'mx-auto grid h-10 w-10 place-items-center rounded-full font-serif text-lg leading-none transition focus:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 dark:focus-visible:ring-offset-card',
                    selected
                      ? 'bg-coral font-bold text-white shadow-[0_10px_22px_rgba(226,27,45,0.25)]'
                      : cell.isToday
                        ? 'font-bold text-coral ring-1 ring-coral/30 hover:bg-coral/10'
                        : cell.inMonth
                          ? 'text-ink hover:bg-ink/5 dark:hover:bg-white/10'
                          : 'text-muted hover:bg-ink/5 dark:hover:bg-white/10'
                  )}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={applyDate}
            className="mt-6 h-12 w-full rounded-full bg-ink text-[0.6875rem] font-semibold uppercase tracking-[0.16em] text-canvas transition hover:bg-coral hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 dark:focus-visible:ring-offset-card"
          >
            {copy.apply}
          </button>
        </div>
      )}
    </div>
  );
}
