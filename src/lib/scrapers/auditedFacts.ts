import { canonicalExternalId } from './externalId';
import type { ScrapedShow } from './types';

// Facts checked by hand that a source's own page gets wrong.
//
// A nightly scan rewrites every row it finds, so a correction made in the
// database lasts until the next one. These are applied on the way in instead,
// by the address of the listing they are about.
//
// Each entry needs a reason a reader can check. It is for the few listings
// where being wrong costs somebody their evening, not a place to tidy up
// titles; an entry can be deleted once its event is over.

type AuditedFacts = Partial<
  Pick<ScrapedShow, 'startsAt' | 'endsAt' | 'priceCents' | 'priceText'>
>;

const santiago = (local: string) => new Date(`${local}:00-03:00`);

const AUDITED: Record<string, AuditedFacts> = {
  // New Year's Eve, checked on 2026-12-31.
  //
  // The landing gives no end, and without one the event reads as over a minute
  // after its doors open. Red Bull's guide gives it, and the price is the
  // general ticket on the landing's own table.
  'https://puntoticket.com/anyma-2026': {
    endsAt: santiago('2027-01-01T07:00'),
    priceCents: 81550,
    priceText: '81550 CLP',
  },
  // "GENERAL desde $17.250", on the page and in no markup the adapter reads.
  'https://puntoticket.com/evento/ano-nuevo-vive-2027': {
    priceCents: 17250,
    priceText: '17250 CLP',
  },
  // The clubs' own sites give the day alone; La Tercera (29 Dec) and Duplos
  // both give the doors, after midnight.
  'https://amanda.cl/evento/wishes-ano-nuevo-en-amanda': {
    startsAt: santiago('2027-01-01T01:00'),
    endsAt: santiago('2027-01-01T06:00'),
  },
  'https://clubchocolate.cl/evento/ano-nuevo-en-chocolate': {
    startsAt: santiago('2027-01-01T01:00'),
    endsAt: santiago('2027-01-01T06:00'),
  },
  // Listed at 23:55; its own description and La Tercera say 00:30.
  'https://ticketplus.cl/events/ano-nuevo-subte-2027-jueves-31-diciembre-club-subterraneo-23': {
    startsAt: santiago('2027-01-01T00:30'),
  },
};

// Cancelled, and still in its source's catalogue: the page stays up to carry
// the notice, so nothing about the scan can tell. Not stored, and a row that is
// already there is switched off by hand.
const CANCELLED = new Set([
  // "COMUNICADO OFICIAL – CANCELACIÓN", on PuntoTicket, 31 December 2026.
  'https://puntoticket.com/evento/los-mirlos-teatro-coliseo-dic-2026',
  'https://puntoticket.com/los-mirlos-ano-nuevo',
]);

const address = (show: ScrapedShow) => canonicalExternalId(show.sourceUrl ?? show.externalId);

export function isKnownCancelled(show: ScrapedShow): boolean {
  return CANCELLED.has(address(show));
}

/** The scraped listing with whatever has been checked by hand put right. */
export function withAuditedFacts(show: ScrapedShow): ScrapedShow {
  const facts = AUDITED[address(show)];
  return facts ? { ...show, ...facts } : show;
}
