const DISPLAY_TZ = 'America/Santiago';

export function santiagoDateKey(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: DISPLAY_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function addDaysToKey(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

export function isDateKey(value: string | undefined | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const FALLBACK_OFFSET = '-04:00';

/**
 * UTC offset in force in Santiago at `at`, as "-04:00" / "-03:00". Chile runs
 * DST (-03:00 roughly September–April), so a hardcoded offset shifts every day
 * boundary by an hour for half the year — which silently moves events in and
 * out of the weekend/day windows.
 */
export function santiagoOffset(at: Date): string {
  let name: string | undefined;
  try {
    name = new Intl.DateTimeFormat('en-US', { timeZone: DISPLAY_TZ, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((part) => part.type === 'timeZoneName')?.value;
  } catch {
    // `longOffset` needs full ICU. On a runtime without it, winter time is a
    // better answer than a crashed page.
    return FALLBACK_OFFSET;
  }
  const match = name ? /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name) : null;
  if (!match) return FALLBACK_OFFSET;
  const [, sign, hours, minutes = '00'] = match;
  return `${sign}${hours.padStart(2, '0')}:${minutes}`;
}

/** Instant of local midnight in Santiago on `dateKey`. */
export function santiagoMidnight(dateKey: string): Date {
  // Resolve twice: the first pass uses the offset at midday UTC on that date to
  // land close, the second uses the offset actually in force at that instant,
  // which settles the DST-transition days.
  const probe = new Date(`${dateKey}T00:00:00${santiagoOffset(new Date(`${dateKey}T12:00:00Z`))}`);
  return new Date(`${dateKey}T00:00:00${santiagoOffset(probe)}`);
}

export function dateKeyRange(dateKey: string): { start: Date; endExclusive: Date } {
  return {
    start: santiagoMidnight(dateKey),
    endExclusive: santiagoMidnight(addDaysToKey(dateKey, 1)),
  };
}

export function weekendWindow(todayKey = santiagoDateKey(new Date())): { start: string; end: string } {
  const [year, month, day] = todayKey.split('-').map(Number);
  const dow = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  // Saturday–Sunday window: Monday–Friday jump ahead to the coming Saturday;
  // Saturday is itself the start; Sunday keeps the weekend that began Saturday.
  const daysUntilSaturday = dow === 0 ? -1 : 6 - dow;
  const start = addDaysToKey(todayKey, daysUntilSaturday);
  return { start, end: addDaysToKey(start, 1) };
}

export function weekendEventHref(): string {
  return '/fin-de-semana';
}

export function weekendDateRange(): { start: Date; endExclusive: Date } {
  const { start, end } = weekendWindow();
  return { start: dateKeyRange(start).start, endExclusive: dateKeyRange(end).endExclusive };
}

/**
 * The hour of the day in Santiago (0–23) at `date`. Read from the display zone
 * rather than the server's, so "tonight" means tonight where the events are.
 */
export function santiagoHour(date: Date): number {
  const value = new Intl.DateTimeFormat('en-GB', {
    timeZone: DISPLAY_TZ,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(date);
  return Number(value);
}
