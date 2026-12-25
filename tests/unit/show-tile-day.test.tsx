import { renderToStaticMarkup } from 'react-dom/server';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';

// A listing that spans more than one day has to say which day each event is on.
// /lugares/claro-arena printed "Fan Fest Cruzado 19:00" and left the reader to
// open it to learn it was two weeks away.

const base = {
  id: 'cmx5falbw009p17j3o4vduck8',
  title: 'Fan Fest Cruzado',
  venue: 'Claro Arena',
  categories: ['deportes'],
  priceCents: null,
  currency: 'CLP',
  sourceUrl: 'https://www.puntoticket.com/fan-fest',
  imageUrl: null,
  theater: { name: 'PuntoTicket', website: null },
};

function render(show: Partial<typeof base> & { startsAt: Date | null; endsAt?: Date | null }, showDay = true) {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <ShowTileGrid freeLabel="Gratis" locale="es" shows={[{ ...base, ...show }]} showDay={showDay} />
  );
  return host.querySelector('time');
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('the day on a tile', () => {
  it('is printed with the hour, and with the year once it is not this one', () => {
    const time = render({ startsAt: new Date('2027-01-08T22:00:00Z') });
    expect(time?.textContent).toBe('vie, 8 ene 2027 · 19:00');
    expect(time?.getAttribute('datetime')).toBe('2027-01-08T22:00:00.000Z');
  });

  it('gives a run under way its closing day', () => {
    const time = render({
      startsAt: new Date('2026-12-01T12:00:00Z'),
      endsAt: new Date('2026-12-27T22:00:00Z'),
    });
    expect(time?.textContent).toBe('Hasta el dom, 27 dic');
    expect(time?.getAttribute('datetime')).toBe('2026-12-27');
  });

  it('keeps a night that has already begun on its own day', () => {
    const time = render({
      startsAt: new Date('2026-12-23T14:00:00Z'),
      endsAt: new Date('2026-12-24T07:00:00Z'),
    });
    expect(time?.textContent).toBe('mié, 23 dic · 11:00');
  });

  it('prints no hour the source never gave', () => {
    // Midnight in Santiago is how a date without a time is stored.
    const time = render({ startsAt: new Date('2026-12-26T03:00:00Z') });
    expect(time?.textContent).toBe('sáb, 26 dic');
  });

  it('is left off where the page is about a single day, and where there is none', () => {
    expect(render({ startsAt: new Date('2026-12-26T22:00:00Z') }, false)).toBeNull();
    expect(render({ startsAt: null })).toBeNull();
  });
});
