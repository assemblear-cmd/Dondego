import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '@/i18n/dictionaries/en.json';
import es from '@/i18n/dictionaries/es.json';
import { formatShowTime } from '@/lib/format';

// One rule, held here for the whole site: a listing prints the exact hour an
// event starts, or it prints nothing where the hour would go.
//
// The stand-ins that broke it read as showtimes. "Time TBA" filled the red
// hour line of every date-only listing, "Ongoing" filled it for a run that had
// opened on an earlier day — both in the slot a reader scans to decide whether
// they can make it tonight. A blank line says the same thing honestly.
//
// The formatter already returns null for an hour no source ever published
// (`formatShowTime`); what regressed was the call sites putting a label back
// with `?? t.tba`. So this guards the labels themselves: with no such string in
// the dictionaries, there is nothing for a call site to fall back to.

const TIME_PLACEHOLDER =
  /\b(time (to be announced|tba)|hora (a|por) confirmar|horario por confirmar|ongoing|en curso)\b/i;

function stringsIn(value: unknown, path: string[] = []): [string, string][] {
  if (typeof value === 'string') return [[path.join('.'), value]];
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, child]) => stringsIn(child, [...path, key]));
  }
  return [];
}

describe('the site-wide showtime rule', () => {
  it.each([
    ['es', es],
    ['en', en],
  ])('leaves no time placeholder in the %s dictionary', (_locale, dictionary) => {
    const offenders = stringsIn(dictionary).filter(([, value]) => TIME_PLACEHOLDER.test(value));

    expect(offenders).toEqual([]);
  });

  it('gives no hour for a source that published only a date', () => {
    // Santiago midnight is where a bare date lands; nothing really starts then.
    expect(formatShowTime('2026-09-02T04:00:00.000Z', 'es')).toBeNull();
    expect(formatShowTime('2026-09-02T23:00:00.000Z', 'es')).toBe('19:00');
  });

  it('keeps no listing surface reaching for a placeholder label', () => {
    // The calendar is the surface that regressed twice: its poster is the only
    // one with a line dedicated to the hour.
    const source = readFileSync(
      join(process.cwd(), 'src/app/[locale]/calendario/CalendarListing.tsx'),
      'utf8'
    );

    expect(source).not.toMatch(/t\.(tba|ongoing)/);
  });
});
