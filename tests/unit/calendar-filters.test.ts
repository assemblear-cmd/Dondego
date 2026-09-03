import { describe, expect, it } from 'vitest';
import { calendarFilterHref, readCalendarFilter } from '@/lib/calendar-filters';

describe('what the calendar is filtered by', () => {
  it('reads the idea a link names', () => {
    expect(readCalendarFilter({ vibe: 'gratis' })).toEqual({ vibe: 'gratis' });
  });

  it('reads the category a link names', () => {
    expect(readCalendarFilter({ category: 'fiesta-y-vida-nocturna' })).toEqual({
      category: 'fiesta-y-vida-nocturna',
    });
  });

  // The bug this rule exists for: "Gratis 24" lit on the bar over a page
  // holding the one free nightlife event, because a category nobody could see
  // was narrowing it.
  it('keeps only the idea when a link carries both', () => {
    expect(readCalendarFilter({ vibe: 'gratis', category: 'fiesta-y-vida-nocturna' })).toEqual({
      vibe: 'gratis',
    });
  });

  it('ignores filters the catalogue does not have', () => {
    expect(readCalendarFilter({ vibe: 'barato', category: 'jazz' })).toEqual({});
    expect(readCalendarFilter({})).toEqual({});
  });
});

describe('where a filter chip points', () => {
  it('asks for its own filter and nothing else', () => {
    expect(calendarFilterHref({ vibe: 'gratis' })).toBe('/calendario?vibe=gratis');
    expect(calendarFilterHref({ category: 'concierto' })).toBe('/calendario?category=concierto');
  });

  it('sends the chip that is already on back to the whole calendar', () => {
    expect(calendarFilterHref()).toBe('/calendario');
    expect(calendarFilterHref({})).toBe('/calendario');
  });

  it('never stacks an idea and a category in one link', () => {
    expect(calendarFilterHref({ vibe: 'gratis', category: 'fiesta-y-vida-nocturna' })).toBe(
      '/calendario?vibe=gratis'
    );
  });
});
