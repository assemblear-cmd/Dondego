import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';
import { eventOrganizer } from '@/lib/event-organizer';
import type { DateShow } from '@/lib/data/shows';

// The credits printed on the posters themselves — not the `title` tooltip,
// which already carried the source before the tile started showing it.
function credits(shows: DateShow[]): string[] {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <ShowTileGrid freeLabel="Gratis" locale="es" shows={shows} tbaLabel="Por confirmar" />
  );

  return Array.from(host.querySelectorAll('a p')).map((node) => node.textContent ?? '');
}

function show(overrides: Partial<DateShow> & { id: string; theater: DateShow['theater'] }): DateShow {
  const base = {
    title: `Show ${overrides.id}`,
    startsAt: new Date('2026-08-28T22:30:00Z'),
    venue: null,
    category: 'concierto',
    categories: ['concierto'],
    priceText: null,
    priceCents: null,
    currency: 'CLP',
    sourceUrl: 'https://example.com/tickets/1',
    imageUrl: null,
    ...overrides,
  };

  // The date page hands the grid what `getShowsForDate` resolved, so the
  // fixture credits its shows through the same function the query does.
  const organizer = eventOrganizer(base);
  return { ...base, organizer: organizer ? { name: organizer } : null };
}

describe('a poster on a date page credits its source', () => {
  it('names the venue that runs the programme', () => {
    expect(
      credits([
        show({ id: '1', theater: { name: 'Teatro Municipal de Santiago', website: null, categories: [] } }),
      ])
    ).toEqual(['Teatro Municipal de Santiago']);
  });

  it('names the organisation, not the ticketing platform the listing came through', () => {
    expect(
      credits([
        show({
          id: '2',
          venue: 'Club Subterráneo',
          theater: { name: 'PuntoTicket', website: null, categories: ['ticketera'] },
        }),
      ])
    ).toEqual(['Club Subterráneo']);
  });

  it('leaves the credit off rather than printing an empty line', () => {
    expect(credits([show({ id: '3', theater: { name: '', website: null, categories: [] } })])).toEqual([]);
  });
});
