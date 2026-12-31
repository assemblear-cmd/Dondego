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
  // PuntoTicket's landings for these two print no hour, so the adapter assumed
  // 19:00. Independent agendas (Panoramatch, Suitip, Red Bull) give 20:00 and 23:59.
  'https://puntoticket.com/anyma-2026': {
    startsAt: santiago('2026-12-31T20:00'),
    endsAt: santiago('2027-01-01T07:00'),
  },
  'https://puntoticket.com/los-mirlos-ano-nuevo': { startsAt: santiago('2026-12-31T23:59') },
  // Ticketplus answers 0 for an event with nothing on sale. It is not free.
  'https://ticketplus.cl/events/ALTITUD-2027': { priceCents: null, priceText: null },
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

/** The scraped listing with whatever has been checked by hand put right. */
export function withAuditedFacts(show: ScrapedShow): ScrapedShow {
  const facts = AUDITED[canonicalExternalId(show.sourceUrl ?? show.externalId)];
  return facts ? { ...show, ...facts } : show;
}
