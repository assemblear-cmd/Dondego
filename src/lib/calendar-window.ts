import { addDaysToKey, isDateKey, santiagoDateKey } from '@/lib/weekend';

// Which days have a page of their own.
//
// A day page used to exist for every date anyone could spell — 1990-01-01
// rendered as readily as tomorrow — and each one linked to its neighbours. To a
// crawler that is a corridor with no end, and walking it cost the host more
// compute than every reader of the site put together; that is what took the
// site offline in November 2026. So the days are a window around today: far
// enough back that a link shared last week still opens, far enough ahead to
// cover what venues have announced, and a 404 beyond either edge.

/** How many days behind today still have a page. */
export const DATE_PAGE_DAYS_BACK = 7;

/** How many days ahead of today already have one. */
export const DATE_PAGE_DAYS_AHEAD = 90;

/**
 * True for a real date that is already behind the window: a day that had a
 * page once and no longer does.
 *
 * Search engines and assistants go on sending readers to those days for weeks
 * after they pass, and a 404 gives them nowhere to go. The middleware sends
 * them to the calendar instead. A redirect costs no render and leads to one
 * address, so the corridor described above stays closed.
 */
export function isExpiredDateKey(
  value: string | undefined | null,
  now: Date = new Date()
): value is string {
  return isDateKey(value) && value < addDaysToKey(santiagoDateKey(now), -DATE_PAGE_DAYS_BACK);
}

/** True for a well-formed date inside the window around `now`, in Santiago. */
export function isDatePageKey(value: string | undefined | null, now: Date = new Date()): value is string {
  if (!isDateKey(value)) return false;

  // Date keys are zero-padded ISO days, so they order the way strings do.
  const today = santiagoDateKey(now);
  return (
    value >= addDaysToKey(today, -DATE_PAGE_DAYS_BACK) &&
    value <= addDaysToKey(today, DATE_PAGE_DAYS_AHEAD)
  );
}
