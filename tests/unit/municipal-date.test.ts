import { parseMunicipalDate } from '@/lib/scrapers';
import { isSantiagoMidnight, santiagoTime } from '@/lib/scrapers/dates';

// Teatro Municipal prints every function's hour on the show page, with the dash
// before it as a numeric entity. Read without resolving that entity the hour was
// never found, and all of the venue's listings said 19:00.

const NOW = Date.UTC(2026, 11, 26, 12, 0);

/** The shape of the block as municipal.cl serves it. */
function fechas(...lines: string[]): string {
  const rows = lines.map((l) => `<span style="font-weight: 400;">${l}</span>`).join('<br />\n');
  return `<main><p><span><strong>FECHAS</strong></span><br />\n</p>\n<p>${rows}</p>
    <p>VENTA BOLETERÍA</p><p>FUNCIONES FUERA DE ABONO: 5 de enero &#8211; 10:00 horas</p></main>`;
}

describe('parseMunicipalDate', () => {
  it('reads the hour behind an entity dash', () => {
    const html = fechas(
      'Domingo 18 de julio\u00a0 &#8211; 20:00 horas',
      'Sábado 24 de julio\u00a0 &#8211; 20:00 horas'
    );
    expect(parseMunicipalDate(html, NOW)).toEqual(santiagoTime(2027, 6, 18, 20, 0));
  });

  it('takes the first function when a day has several', () => {
    const html = fechas('Sábado 26 de junio – 16:00 hrs', 'Sábado 26 de junio – 12:00 hrs');
    expect(parseMunicipalDate(html, NOW)).toEqual(santiagoTime(2027, 5, 26, 12, 0));
  });

  it('leaves the hour out when the page prints none', () => {
    const date = parseMunicipalDate(fechas('Domingo 18 de julio de 2027'), NOW);
    expect(date).toEqual(santiagoTime(2027, 6, 18));
    expect(isSantiagoMidnight(date!)).toBe(true);
  });
});
