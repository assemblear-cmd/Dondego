import { describe, expect, it } from 'vitest';
import { parseEventRef } from '@/lib/promotion/eventRef';

const ID = 'clx0synthetic0000id';

describe('parseEventRef', () => {
  it('reads the id out of an absolute event URL', () => {
    expect(parseEventRef(`https://dondego.es/events/${ID}`)).toBe(ID);
    expect(parseEventRef(`http://localhost:3000/events/${ID}`)).toBe(ID);
  });

  it('ignores query strings, hashes and trailing slashes', () => {
    expect(parseEventRef(`https://dondego.es/events/${ID}/`)).toBe(ID);
    expect(parseEventRef(`https://dondego.es/events/${ID}?utm_source=ig`)).toBe(ID);
    expect(parseEventRef(`/events/${ID}#tickets`)).toBe(ID);
  });

  it('accepts a bare path and a bare id', () => {
    expect(parseEventRef(`/events/${ID}`)).toBe(ID);
    expect(parseEventRef(`events/${ID}`)).toBe(ID);
    expect(parseEventRef(`  ${ID}  `)).toBe(ID);
  });

  it('rejects links that do not name an event', () => {
    expect(parseEventRef('')).toBeNull();
    expect(parseEventRef('https://dondego.es/teatros')).toBeNull();
    expect(parseEventRef('/organizer/events')).toBeNull();
    expect(parseEventRef(`/teatros/${ID}`)).toBeNull();
    // A path is never read as a bare id, however event-shaped it looks.
    expect(parseEventRef('/calendario')).toBeNull();
  });
});
