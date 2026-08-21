import { gamPrice } from '@/lib/scrapers';
import { auditScrapedPrice } from '@/lib/scrapers/priceAudit';

// GAM prints every fare for a run in one block, one per line, cheapest last —
// and most of those fares are conditional. Reading the block's lowest number
// put the concession price on the card: Sirenas at $10.500 when the ticket is
// $15.000, Tres Marías at $9.750 when that is Thursday's price and the other
// four performances cost $15.000.
//
// These fixtures are the shapes gam.cl actually prints, including the four
// qualifiers that made the naive reading wrong: a concession, a weekday, a
// presale, and a seat class.

function page(block: string): string {
  return `<html><body><main>
    <h1>Obra</h1>
    <p>28 ago - 13 sep 2026</p>
    <p>Sala A2 (Edificio A, piso 1)</p>
    ${block}
    <p>-20% descuento socios Club La Tercera.</p>
    <p>-2x1 Gral. Membresía BiblioGAM solo viernes.</p>
  </main></body></html>`;
}

/** A concession fare sits under the general one. gam.cl/…/sirenas/ */
const CONCESSION = page(`
  <p>$15.000 Gral.<br>$10.500 Personas mayores, estudiantes, personas cuidadoras y personas con discapacidad.<br>*Más cargo por servicio.</p>`);

/** "Gral." qualified by a weekday. gam.cl/…/tres-marias-y-una-rosa/ */
const WEEKDAY = page(`
  <p>$15.000 Gral.<br>$10.500 Personas mayores, estudiantes, personas cuidadoras y personas con discapacidad.<br>*Más cargo por servicio.</p>
  <p>$9.750 Gral. cada jueves</p>
  <p>No acumulable con otras promociones</p>`);

/** A presale, which ends. gam.cl/…/la-ley-shia-sokio/ */
const PRESALE = page(`<p>$25.000 Preventa Gral.<br>$35.000 Gral.<br>*Más cargo por servicio.</p>`);

/** Seat classes, one dearer and one cheaper. gam.cl/…/la-pergola-de-las-flores/ */
const SEAT_CLASSES = page(`
  <p>$20.000 Gral.<br>$14.000 Personas mayores, estudiantes, personas cuidadoras y personas con discapacidad.</p>
  <p>$27.000 VIP (mejores ubicaciones)<br>$10.000 Vista parcial</p>`);

/** Two runs on one page, each with its own general fare. gam.cl/…/tormenta/ */
const TWO_RUNS = page(`
  <p>Funciones FAMFEST: 22 al 23 Ago</p>
  <p>$10.000 Gral.<br>$5.000 Personas mayores, estudiantes y niños.<br>*Más cargo por servicio.</p>
  <p>Funciones GAM: 29 al 30 Ago</p>
  <p>$9.000 Gral.<br>$6.300 Personas mayores, estudiantes, personas cuidadoras y personas con discapacidad.</p>`);

/** An award, not a fare. gam.cl/…/masterclass-escritura-creativa/ */
const AWARDED = page(`<p>$60.000.- Valor preferencial 3 mejores postulaciones<br>$80.000 Gral.</p>`);

/** One flat charge, no labels anywhere. gam.cl/…/torneo-nacional-ilan-2026/ */
const UNLABELLED = page(`<p>Inscripción $39.990.</p>`);

const FREE = page(`<p>Entrada liberada, por orden de llegada.</p>`);

const NO_PRICE = page(`<p>Consultar en boletería.</p>`);

describe('gamPrice', () => {
  it('quotes the general fare, not the concession under it', () => {
    expect(gamPrice(CONCESSION)).toEqual({ priceCents: 15000, priceText: '15.000 CLP' });
  });

  it('ignores a general fare that only applies on one weekday', () => {
    expect(gamPrice(WEEKDAY).priceCents).toBe(15000);
  });

  it('ignores a presale, which the reader may already have missed', () => {
    expect(gamPrice(PRESALE).priceCents).toBe(35000);
  });

  it('ignores seat classes above and below the general fare', () => {
    expect(gamPrice(SEAT_CLASSES).priceCents).toBe(20000);
  });

  it('takes the cheaper general fare when a page carries two runs', () => {
    expect(gamPrice(TWO_RUNS).priceCents).toBe(9000);
  });

  it('ignores a price awarded to a few applicants', () => {
    expect(gamPrice(AWARDED).priceCents).toBe(80000);
  });

  it('falls back to the lowest amount when nothing is labelled', () => {
    expect(gamPrice(UNLABELLED)).toEqual({ priceCents: 39990, priceText: '39.990 CLP' });
  });

  it('reads free wording when the page prints no amount', () => {
    expect(gamPrice(FREE)).toEqual({ priceCents: 0, priceText: '0 CLP' });
  });

  it('leaves a page with neither an amount nor free wording alone', () => {
    expect(gamPrice(NO_PRICE)).toEqual({ priceCents: null, priceText: null });
  });

  it('never reads a percentage discount line as a fare', () => {
    // "-20% descuento" and "-2x1 Gral. Membresía BiblioGAM" sit in every
    // fixture; neither carries a $, so neither may reach the tally.
    for (const html of [CONCESSION, WEEKDAY, SEAT_CLASSES]) {
      expect(gamPrice(html).priceCents).toBeGreaterThanOrEqual(15000);
    }
  });

  it('stores an amount the price gate then accepts', () => {
    // priceCents and priceText are two readings of one fare; the gate exists to
    // catch them disagreeing, so the pair this returns must survive it.
    for (const html of [CONCESSION, WEEKDAY, PRESALE, SEAT_CLASSES, TWO_RUNS, UNLABELLED]) {
      const { priceCents, priceText } = gamPrice(html);
      expect(auditScrapedPrice({ priceCents, priceText }).verdict).toBe('ok');
    }
  });
});
