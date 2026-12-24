import { describe, expect, it } from 'vitest';
import { calendarMetadata } from '@/app/[locale]/calendario/CalendarListing';
import { generateMetadata as eventsMetadata } from '@/app/[locale]/events/page';
import { generateMetadata as weekendMetadata } from '@/app/[locale]/fin-de-semana/page';
import { readCalendarFilter } from '@/lib/calendar-filters';
import { listingIndexing } from '@/lib/seo';

// A listing narrowed by its query string is a view of that listing, not a page
// of its own.
//
// The bug this guards: /calendario?category=tecnologia named /calendario as
// its canonical and said nothing else. A canonical is a request, and a search
// engine turns it down when the two addresses do not show the same thing — and
// one category of the calendar is not the calendar. So the filter was indexed,
// under the calendar's own title, and Google sent readers looking for "the
// events calendar" to the technology slice of it.

const NOINDEX = { index: false, follow: true };

describe('listingIndexing', () => {
  it('names the whole listing as its own canonical, in every edition', () => {
    expect(listingIndexing('/calendario', 'es', { filtered: false })).toEqual({
      alternates: {
        canonical: '/calendario',
        languages: { es: '/calendario', en: '/en/calendario', 'x-default': '/calendario' },
      },
    });
    expect(listingIndexing('/calendario', 'en', { filtered: false }).alternates?.canonical).toBe(
      '/en/calendario'
    );
  });

  it('keeps a filtered view out of the index and lets its links be followed', () => {
    expect(listingIndexing('/calendario', 'es', { filtered: true })).toEqual({ robots: NOINDEX });
  });

  // "I am that page" and "drop me" in one breath is two instructions a crawler
  // has to choose between; the one it must not be free to ignore goes alone.
  it('does not also point a filtered view at the whole listing', () => {
    expect(listingIndexing('/calendario', 'es', { filtered: true })).not.toHaveProperty(
      'alternates'
    );
  });
});

describe('the calendar', () => {
  const calendar = async (
    searchParams: { vibe?: string; category?: string },
    locale: 'es' | 'en' = 'es'
  ) => calendarMetadata(locale, readCalendarFilter(searchParams));

  it('is indexed whole, at its own address', async () => {
    const metadata = await calendar({});

    expect(metadata.title).toBe('Calendario de panoramas en Santiago');
    expect(metadata.alternates?.canonical).toBe('/calendario');
    expect(metadata.robots).toBeUndefined();
  });

  it('is not indexed one category at a time', async () => {
    const metadata = await calendar({ category: 'tecnologia' });

    expect(metadata.robots).toEqual(NOINDEX);
    expect(metadata.alternates).toBeUndefined();
  });

  it('is not indexed one idea at a time', async () => {
    const metadata = await calendar({ vibe: 'gratis' });

    expect(metadata.robots).toEqual(NOINDEX);
    expect(metadata.alternates).toBeUndefined();
  });

  // Wherever the address does end up — a browser tab, a link pasted into a
  // chat, a crawler that reads no robots tag — it says what it is a slice of.
  it('names its filter in the title, so the slice is never passed off as the whole', async () => {
    expect((await calendar({ category: 'tecnologia' })).title).toBe(
      'Tecnología — Calendario de panoramas en Santiago'
    );
    expect((await calendar({ vibe: 'gratis' })).title).toBe(
      'Gratis — Calendario de panoramas en Santiago'
    );
    expect((await calendar({ category: 'tecnologia' }, 'en')).title).toBe(
      'Technology — Santiago Events Calendar'
    );
  });

  // A filter the page does not recognise changes nothing on it: that address
  // really is a copy of the calendar, and a canonical is the right answer.
  it('treats a filter it does not know as the whole calendar', async () => {
    const metadata = await calendar({ category: 'no-existe' });

    expect(metadata.title).toBe('Calendario de panoramas en Santiago');
    expect(metadata.alternates?.canonical).toBe('/calendario');
    expect(metadata.robots).toBeUndefined();
  });

  it('follows the same rule in English', async () => {
    expect((await calendar({}, 'en')).alternates?.canonical).toBe('/en/calendario');
    expect((await calendar({ category: 'concierto' }, 'en')).robots).toEqual(NOINDEX);
  });
});

describe('the weekend', () => {
  const weekend = (searchParams: { category?: string }) =>
    weekendMetadata({
      params: Promise.resolve({ locale: 'es' }),
      searchParams: Promise.resolve(searchParams),
    });

  it('is indexed whole', async () => {
    const metadata = await weekend({});

    expect(metadata.alternates?.canonical).toBe('/fin-de-semana');
    expect(metadata.robots).toBeUndefined();
  });

  it('is not indexed one category at a time', async () => {
    const metadata = await weekend({ category: 'concierto' });

    expect(metadata.robots).toEqual(NOINDEX);
    expect(metadata.alternates).toBeUndefined();
  });

  it('treats a category it does not know as the whole weekend', async () => {
    expect((await weekend({ category: 'no-existe' })).alternates?.canonical).toBe('/fin-de-semana');
  });
});

describe('the search', () => {
  const search = (
    searchParams: Awaited<Parameters<typeof eventsMetadata>[0]['searchParams']>
  ) =>
    eventsMetadata({
      params: Promise.resolve({ locale: 'es' }),
      searchParams: Promise.resolve(searchParams),
    });

  it('is indexed as the catalogue when nothing is searched for', async () => {
    const metadata = await search({});

    expect(metadata.alternates?.canonical).toBe('/events');
    expect(metadata.robots).toBeUndefined();
  });

  it.each([
    ['a query', { query: 'jazz' }],
    ['a city', { city: 'Santiago' }],
    ['a date', { date: '2026-12-24' }],
    ['a period', { period: 'weekend' }],
    ['a category', { category: 'concierto' }],
    // The slugs the curated menu still links with.
    ['a legacy category', { category: 'music' }],
  ])('is not indexed once narrowed by %s', async (_, searchParams) => {
    const metadata = await search(searchParams);

    expect(metadata.robots).toEqual(NOINDEX);
    expect(metadata.alternates).toBeUndefined();
  });

  it('treats a category it does not know as the whole catalogue', async () => {
    expect((await search({ category: 'no-existe' })).alternates?.canonical).toBe('/events');
  });
});
