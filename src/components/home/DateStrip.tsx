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
// number rather than by a filled chip. Days are precomputed on the server so
// SSR and hydration agree.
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
        const active = selectedIso ? d.iso === selectedIso : i === 0;
        return (
          <Link
            key={d.iso}
            href={`/calendario/${d.iso}`}
            aria-current={active ? 'date' : undefined}
            className="group flex min-w-[3rem] flex-col items-center px-2.5 leading-none text-ink no-underline transition hover:text-coral sm:px-3.5"
          >
            <span
              className={clsx(
                'font-serif text-xl font-bold leading-none sm:text-[1.4rem]',
                active && 'underline decoration-2 underline-offset-[5px]'
              )}
            >
              {d.day}
            </span>
            <span className="mt-1.5 text-[11px] leading-none text-muted group-hover:text-coral">
              {d.month}
            </span>
            <span
              className={clsx(
                'mt-1 font-serif text-[11px] italic leading-none group-hover:text-coral',
                d.isWeekend ? 'text-coral' : 'text-muted'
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
