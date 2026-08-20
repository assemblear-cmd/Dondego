import { parseMunicipalPrice } from '@/lib/scrapers';
import { auditScrapedPrice } from '@/lib/scrapers/priceAudit';

// Teatro Municipal de Santiago publishes a price on every show page and the
// adapter used to store none of them. These fixtures keep the shapes the site
// actually prints — a full ladder, a single general price, and two ways of
// saying free — plus the two traps that made the naive readings wrong.

/** The site chrome, on every page: a nav link that says "gratuitas". */
const NAV = `
  <header><nav>
    <ul><li><a href="/actividades-gratuitas/">Actividades gratuitas</a></li>
        <li><a href="/entradas">Entradas y Abonos</a></li></ul>
  </nav></header>`;

/** Yoast copies the ladder into og:description and cuts it off mid-list. */
const TRUNCATED_HEAD = `<head>
  <meta property="og:description" content="..Cascanueces..Precios.Gold $42.000 Precio 1 $35.000 Precio 2 $29.000 Precio 3 $" />
</head>`;

function page(body: string, head = '<head></head>'): string {
  return `<html>${head}<body>${NAV}<main>${body}</main></body></html>`;
}

const LADDER = page(
  `<h3>Precios</h3>
   <p>Gold $42.000 Precio 1 $35.000 Precio 2 $29.000 Precio 3 $23.000 Precio 4 $17.000
      Precio 5 $13.000 Precio 6 $11.000 Precio 7 $5.000 Precio 8 $ 3.000 (sin numerar, por orden de llegada)</p>
   <h3>Duración</h3><p>1 hora, sin intermedio.</p>`,
  TRUNCATED_HEAD
);

describe('parseMunicipalPrice', () => {
  it('takes the cheapest rung of the price ladder', () => {
    // "Precio 8 $ 3.000" — a space after the $ and the cheapest seat last.
    expect(parseMunicipalPrice(LADDER)).toEqual({ priceCents: 3000, priceText: '3.000 CLP' });
  });

  it('reads the body, not the truncated og:description in the head', () => {
    // The head's copy of this ladder stops at "Precio 3 $", so a parser that
    // reached it first would call a 3.000-peso ticket a 23.000-peso one.
    expect(parseMunicipalPrice(LADDER).priceCents).not.toBe(23000);
  });

  it('reads a single general price', () => {
    const html = page(
      `<h3>Precio general $14.000</h3><h3>Edad recomendada</h3><p>De 0 a 6 años</p>`
    );
    expect(parseMunicipalPrice(html)).toEqual({ priceCents: 14000, priceText: '14.000 CLP' });
  });

  it('reads the free wordings the site uses under Valor and Precio', () => {
    const valor = page(
      `<h3>Valor</h3><p>Gratuito y por orden de llegada.</p><h3>Edad recomendada</h3>`
    );
    const precio = page(`<h3>Precio</h3><p>Gratuito con donación voluntaria</p><h3>Fechas</h3>`);
    expect(parseMunicipalPrice(valor)).toEqual({ priceCents: 0, priceText: '0 CLP' });
    expect(parseMunicipalPrice(precio)).toEqual({ priceCents: 0, priceText: '0 CLP' });
  });

  it('never calls a paid show free because the navigation says "gratuitas"', () => {
    // The whole reason free wording is only read inside a price block: that nav
    // link is on all 404 pages of the site.
    expect(parseMunicipalPrice(LADDER).priceCents).toBe(3000);
    const noPrice = page(`<h3>Elenco</h3><p>Orquesta Filarmónica de Santiago</p>`);
    expect(parseMunicipalPrice(noPrice)).toEqual({ priceCents: null, priceText: null });
  });

  it('quotes the general price, not the bank-cardholder one', () => {
    // The bigger recitals print two columns. $7.200 is real but needs a Banco
    // de Chile card; anyone else pays $9.000, and that is the price to show.
    const html = page(
      `<h3>Precios</h3>
       <p>PRECIO / BANCO DE CHILE Platea preferencial $160.000 / $128.000 Gold $130.000 / $104.000
          Precio 4 $50.000/ $40.000 Precio 7 $17.000 / $13.600 Galería $9.000 / $7.200 (sin numerar)</p>
       <h3>Duración</h3>`
    );
    expect(parseMunicipalPrice(html)).toEqual({ priceCents: 9000, priceText: '9.000 CLP' });
  });

  it('steps over a stray "precio" that carries no amount', () => {
    const html = page(
      `<p>Consulta el precio en boletería.</p>
       <h3>Precios</h3><p>Gold $80.000 Precio 8 $ 5.500 (sin numerar)</p><h3>Duración</h3>`
    );
    expect(parseMunicipalPrice(html).priceCents).toBe(5500);
  });

  it('stops at the next section instead of swallowing the whole page', () => {
    const html = page(`<h3>Precio general $14.000</h3><h3>Duración</h3><p>$99.000 de utilería</p>`);
    expect(parseMunicipalPrice(html).priceCents).toBe(14000);
  });

  it('says nothing when the page prints no price at all', () => {
    expect(parseMunicipalPrice(page('<p>Próximamente.</p>'))).toEqual({
      priceCents: null,
      priceText: null,
    });
  });

  it('produces a number and a wording the price gate agrees on', () => {
    // Whatever this returns is handed straight to auditScrapedPrice, which
    // drops any price its own label contradicts.
    for (const html of [LADDER, page(`<h3>Precio general $14.000</h3><h3>Fechas</h3>`)]) {
      const parsed = parseMunicipalPrice(html);
      expect(auditScrapedPrice({ ...parsed, currency: 'CLP' }).verdict).toBe('ok');
    }
  });
});
