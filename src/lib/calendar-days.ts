import { EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';
import { santiagoDateKey, santiagoMidnight } from '@/lib/weekend';

// Grouping for /calendario: shows into days, days into categories.
//
// The calendar query keeps multi-day runs that opened earlier and are still
// going (see `showsInRangeWhere`) — a season-ticket campaign, an exhibition.
// Filed under their own `startsAt` those runs printed headings like
// "miércoles, 11 de junio de 2025" at the top of the page, so the calendar
// opened on a date that had already passed. A run that is on today belongs to
// today: everything that started before the current day is folded into it, and
// the page never shows a day earlier than the one it is read on.

export type CalendarDayShow = {
  startsAt: Date | null;
  categories: string[];
};

/** A run that opened on an earlier day carries no start time for today. */
export type CalendarEntry<T> = {
  show: T;
  ongoing: boolean;
};

export type CalendarCategoryBucket<T> = {
  category: EventCategory;
  entries: CalendarEntry<T>[];
};

export type CalendarDay<T> = {
  key: string;
  date: Date;
  categories: CalendarCategoryBucket<T>[];
};

function isEventCategory(value: string): value is EventCategory {
  return (EVENT_CATEGORIES as readonly string[]).includes(value);
}

function primaryCategory(show: CalendarDayShow): EventCategory {
  return show.categories.find(isEventCategory) ?? 'otros';
}

export function groupCalendarDays<T extends CalendarDayShow>(
  shows: T[],
  options: { now: Date; forcedCategory?: EventCategory }
): CalendarDay<T>[] {
  const todayKey = santiagoDateKey(options.now);
  const dayMap = new Map<string, Map<EventCategory, CalendarEntry<T>[]>>();

  for (const show of shows) {
    if (!show.startsAt) continue;

    const startKey = santiagoDateKey(show.startsAt);
    // Date keys are ISO, so a plain string comparison orders them.
    const ongoing = startKey < todayKey;
    const key = ongoing ? todayKey : startKey;
    const categoryMap = dayMap.get(key) ?? new Map<EventCategory, CalendarEntry<T>[]>();
    const category = options.forcedCategory ?? primaryCategory(show);
    const entries = categoryMap.get(category) ?? [];

    entries.push({ show, ongoing });
    categoryMap.set(category, entries);
    dayMap.set(key, categoryMap);
  }

  return [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, categoryMap]) => ({
      key,
      // Midday-agnostic: local midnight on this day, so the heading reads the
      // day itself rather than whichever show happened to open the bucket.
      date: santiagoMidnight(key),
      categories: [...categoryMap.entries()]
        .sort(([a], [b]) => EVENT_CATEGORIES.indexOf(a) - EVENT_CATEGORIES.indexOf(b))
        .map(([category, entries]) => ({
          category,
          // What opens today leads; the runs folded in from earlier days follow.
          entries: [...entries].sort((a, b) => {
            if (a.ongoing !== b.ongoing) return a.ongoing ? 1 : -1;
            return (a.show.startsAt?.getTime() ?? 0) - (b.show.startsAt?.getTime() ?? 0);
          }),
        })),
    }));
}
