import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CalendarPosterTile } from '@/components/events/CalendarPosterTile';

// The calendar's poster is the link to the event: a tap opens the event page
// rather than a fold with the facts in it. These tests hold that line, since
// the tile used to be a `<details>` that swallowed the first tap.
function render(props: Partial<Parameters<typeof CalendarPosterTile>[0]> = {}) {
  const host = document.createElement('div');
  host.innerHTML = renderToStaticMarkup(
    <CalendarPosterTile
      href="/shows/1"
      title="Concierto de prueba"
      imageUrl="https://example.com/poster.jpg"
      seed="1"
      ariaLabel="Concierto de prueba — lunes, 31 de agosto de 2026"
      details={{
        time: '19:00',
        place: 'Movistar Arena',
        price: 'Gratis',
      }}
      {...props}
    />
  );

  return { text: host.textContent ?? '', host };
}

describe('a calendar poster', () => {
  it('is one link straight to the event page', () => {
    const { host } = render();
    const links = Array.from(host.querySelectorAll('a'));

    expect(links.map((node) => node.getAttribute('href'))).toEqual(['/shows/1']);
    expect(host.querySelector('details')).toBeNull();
    expect(host.querySelector('summary')).toBeNull();
  });

  it('prints the title, the hour, the credit and the price', () => {
    const { text } = render();

    expect(text).toContain('Concierto de prueba');
    expect(text).toContain('19:00');
    expect(text).toContain('Movistar Arena');
    expect(text).toContain('Gratis');
  });

  it('prints the title once on the black card an event without artwork gets', () => {
    const { text } = render({ imageUrl: null, blackPoster: true });

    expect(text.match(/Concierto de prueba/g)).toHaveLength(1);
  });

  it('leaves the credit line out rather than printing an empty one', () => {
    const { text } = render({
      details: { time: '19:00', place: null, price: null },
    });

    expect(text).toContain('19:00');
    expect(text).not.toContain('·');
  });

  // A poster prints the hour it starts or prints no hour line at all. The
  // stand-ins that used to fill the slot — "Hora por confirmar" for a source
  // that published only a date, "En curso" for a run that opened earlier —
  // read as showtimes to anyone scanning the column of red hours.
  it('prints no time line at all when the hour is unknown', () => {
    const { text, host } = render({
      details: { time: null, place: 'Teatro Mori', price: null },
    });

    expect(text).toContain('Teatro Mori');
    expect(host.querySelector('.text-coral')).toBeNull();
  });
});
