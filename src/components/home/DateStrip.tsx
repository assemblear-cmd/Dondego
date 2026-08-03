import Link from 'next/link';
import clsx from 'clsx';

export type DayChip = {
  iso: string;
  day: string;
  month: string;
  weekday: string;
  isWeekend: boolean;
};

// Horizontal 7-day picker in the reference's editorial style: hairline-divided
// columns, a bold serif day number, the month under it and the weekday in
// italics — red on weekends. The selected day is marked by underlining its
// number and turning its column coral, rather than by a filled chip. Days are
// precomputed on the server so SSR and hydration agree.
export function DateStrip({
  days,
  ariaLabel,
  selectedIso,
}: {
  days: DayChip[];
  ariaLabel: string;
  selectedIso?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="flex items-stretch divide-x divide-ink/15 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {days.map((d, i) => {
        // The homepage passes no selected date and just marks today. A date
        // page passes the day it is showing, and that one is marked louder —
        // the whole column turns coral — so the reader can see at a glance
        // which day they are looking at. A coral weekday alone would not do:
        // Saturdays and Sundays are already coral.
        const current = selectedIso ? d.iso === selectedIso : false;
        const active = selectedIso ? current : i === 0;
        return (
          <Link
            key={d.iso}
            href={`/calendario/${d.iso}`}
            aria-current={active ? 'date' : undefined}
            className={clsx(
              'group flex min-w-[3rem] flex-col items-center px-2.5 leading-none no-underline transition hover:text-coral sm:px-3.5',
              current ? 'text-coral' : 'text-ink'
            )}
          >
            <span
              className={clsx(
                'font-serif text-xl font-bold leading-none sm:text-[1.4rem]',
                active && 'underline underline-offset-[5px]',
                current ? 'decoration-coral decoration-[3px]' : 'decoration-2'
              )}
            >
              {d.day}
            </span>
            <span
              className={clsx(
                'mt-1.5 text-[11px] leading-none group-hover:text-coral',
                current ? 'text-coral' : 'text-muted'
              )}
            >
              {d.month}
            </span>
            <span
              className={clsx(
                'mt-1 font-serif text-[11px] italic leading-none group-hover:text-coral',
                current || d.isWeekend ? 'text-coral' : 'text-muted'
              )}
            >
              {d.weekday}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
