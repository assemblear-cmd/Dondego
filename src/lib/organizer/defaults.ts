import { addDaysToKey, santiagoDateKey, santiagoMidnight } from '@/lib/weekend';

// Defaults that let an organizer publish an event with nothing but its name.
// Every one of them is a starting point the organizer can change afterwards,
// and every one is prefilled into the form so nothing is decided behind their
// back.

/** Local start hour used when no schedule is given. */
export const DEFAULT_EVENT_START_HOUR = 20;
export const DEFAULT_EVENT_DURATION_HOURS = 3;

/** Ticket the free-by-default event is published with. */
export const DEFAULT_FREE_TICKET_NAME = 'Free entry';
export const DEFAULT_FREE_TICKET_QUANTITY = 1000;

/**
 * Tomorrow at 20:00 Santiago time. An event row needs a slot on the calendar,
 * and a date in the near future keeps a name-only event out of the "already
 * over" bucket that the cleanup archives.
 */
export function defaultEventSchedule(now: Date = new Date()): { startsAt: Date; endsAt: Date } {
  const tomorrow = addDaysToKey(santiagoDateKey(now), 1);
  const startsAt = new Date(
    santiagoMidnight(tomorrow).getTime() + DEFAULT_EVENT_START_HOUR * 60 * 60 * 1000
  );
  const endsAt = new Date(startsAt.getTime() + DEFAULT_EVENT_DURATION_HOURS * 60 * 60 * 1000);
  return { startsAt, endsAt };
}

/** The same defaults in the `YYYY-MM-DDTHH:mm` shape the pickers round-trip. */
export function defaultScheduleFormValues(now: Date = new Date()): {
  startsAt: string;
  endsAt: string;
} {
  const { startsAt, endsAt } = defaultEventSchedule(now);
  return {
    startsAt: startsAt.toISOString().slice(0, 16),
    endsAt: endsAt.toISOString().slice(0, 16),
  };
}
