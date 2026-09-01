import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarPosterTile } from '@/components/events/CalendarPosterTile';

// The calendar's poster is meant to carry the title and nothing else: when,
// where, what kind and how much only appear once the tile is opened. These
// tests hold that line, since every one of those facts used to be printed on
// the row itself.
function render(props: Partial<Parameters<typeof CalendarPosterTile>[0]> = {}) {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <CalendarPosterTile
      href="/shows/1"
      title="Concierto de prueba"
      imageUrl="https://example.com/poster.jpg"
      seed="1"
      ariaLabel="Concierto de prueba — lunes, 31 de agosto de 2026"
      ticketsLabel="Entradas"
      details={{
        time: '19:00',
        place: 'Movistar Arena',
        category: 'Concierto',
        price: 'Gratis',
      }}
      {...props}
    />
  );

  const summary = host.querySelector('summary');
  return {
    poster: summary?.textContent ?? '',
    // Everything the tile keeps folded away — the `details` body minus the
    // summary that stays visible.
    folded: (host.querySelector('details')?.textContent ?? '').replace(summary?.textContent ?? '', ''),
    host,
  };
}

describe('a calendar poster', () => {
  it('shows the title and nothing else', () => {
    const { poster } = render();

    expect(poster).toContain('Concierto de prueba');
    expect(poster).not.toContain('19:00');
    expect(poster).not.toContain('Movistar Arena');
    expect(poster).not.toContain('Gratis');
  });

  it('folds the time, the place, the category and the price behind the tap', () => {
    const { folded } = render();

    expect(folded).toContain('19:00');
    expect(folded).toContain('Movistar Arena');
    expect(folded).toContain('Concierto');
    expect(folded).toContain('Gratis');
    expect(folded).toContain('Entradas');
  });

  it('opens the event page from the folded panel, never from the poster', () => {
    const { host } = render();
    const links = Array.from(host.querySelectorAll('a')).map((node) => node.getAttribute('href'));

    expect(links).toEqual(['/shows/1']);
    expect(host.querySelector('summary a')).toBeNull();
  });

  it('prints the title once on the black card an event without artwork gets', () => {
    const { poster } = render({ imageUrl: null, blackPoster: true });

    expect(poster.match(/Concierto de prueba/g)).toHaveLength(1);
  });

  it('leaves the credit line out rather than printing an empty one', () => {
    const { folded } = render({
      details: { time: 'En curso', place: null, category: 'Exposición', price: null },
    });

    expect(folded).toContain('En curso');
    expect(folded).toContain('Exposición');
    expect(folded).not.toContain('·');
  });
});
