import { foldText, metaContent } from '@/lib/scrapers/html';
import {
  CATEGORY_DESCRIPTION_CHARS,
  describesFilm,
  eventCategoriesFrom,
  normalizeEventCategories,
  SINGLE_PURPOSE_VENUE_KINDS,
  type EventCategory,
} from '@/lib/taxonomy';

// What a Ticketplus listing is.
//
// Ticketplus files each event on shelves and prints them on the event's own
// page, in one line:
//
//   Conciertos y Espectáculos-FESTIVALES-Teatros-Salas-TEATRO ORIENTE-
//   Disciplina-Teatro-TEATRO A MIL 2027-…
//
// Its schema.org type is that same line cut down to its first shelf: every
// event under "Conciertos y Espectáculos" is marked up as a MusicEvent and
// every event that starts with "Teatros" as a TheaterEvent — 143 of 143 and 12
// of 12 on 25 December 2026. But the shelf is "concerts *and shows*": it holds
// the whole theatre festival, the stand-up at El Cachafaz and the planetarium.
// Believing the type put all of them on /conciertos. So the type is not read at
// all, and the shelves are read for the names on them that do mean one thing.

export type TicketplusListing = {
  title: string;
  description?: string | null;
  venue?: string | null;
  /** The shelves, as `ticketplusShelves` reads them. */
  shelves?: string | null;
  /** LOCATION_CATEGORIES our own venue catalogue holds for the hall. */
  venueCategories?: readonly string[];
};

/** The shelves an event page says it is filed on, folded; null when on none. */
export function ticketplusShelves(html: string): string | null {
  const shelves = metaContent(html, 'og:product:category');
  return shelves ? foldText(shelves) : null;
}

/** A shelf by its whole name: "musica" is one, "musica de cine" is not. */
const shelf = (name: string) => new RegExp(`(?:^|-)\\s*(?:${name})\\s*(?=-|$)`);

// The festival's own word for each show, on a shelf ("Disciplina-Danza") or in
// the description ("Disciplina: Danza"). It outranks the title, because titles
// are where the false music is: SILLAS MUSICALES is a dance piece and EL BESO DE
// ROCK HUDSON a play.
const DISCIPLINE_KINDS: [RegExp, EventCategory][] = [
  [/\bmusica\b|\btocatas?\b|\bconciertos?\b|\brecital/, 'concierto'],
  [
    /\bteatro\b|\bdanza\b|\bcirco\b|\bopera\b|\bperformance\b|marionetas|titeres|artes escenicas/,
    'obra-de-teatro',
  ],
];

/** The kind a text of disciplines names first, or null. */
function firstDiscipline(text: string): EventCategory | null {
  const found = DISCIPLINE_KINDS.map(([re, category]) => ({ at: text.search(re), category }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at);
  return found[0]?.category ?? null;
}

function disciplineCategory(listing: TicketplusListing): EventCategory | null {
  const onShelves = new Set(
    [...(listing.shelves ?? '').matchAll(/(?:^|-)disciplina-([^-]+)/g)]
      .map((match) => firstDiscipline(match[1]))
      .filter((category): category is EventCategory => category !== null)
  );
  if (onShelves.size === 1) return [...onShelves][0];
  // A pass for the whole festival is filed under every discipline at once,
  // which says it is none of them.
  if (onShelves.size > 1) return null;

  const stated = listing.description?.match(/\bdisciplinas?\s*:\s*([^\n:]{1,60})/i)?.[1];
  return stated ? firstDiscipline(foldText(stated)) : null;
}

const known = (categories: readonly EventCategory[]) => categories.filter((c) => c !== 'otros');

// A hall called Teatro puts on plays, so a listing there has to say outright
// that it is something else. LA MALA CLASE is a play's title, "Festival Santiago
// Off" the season it runs in, and "humor" and "música" are what it is sold on.
const VENUE_THEATRE = /\bteatro\b/;
const THEATRE_TITLE_KINDS: readonly EventCategory[] = [
  'concierto',
  'festival',
  'exposicion',
  'charla',
  'obra-de-teatro',
  'comedia',
  'fiesta-y-vida-nocturna',
];
const THEATRE_DESCRIPTION_KINDS: [RegExp, EventCategory][] = [
  [/\bconciertos?\b|\brecital(?:es)?\b|\btocatas?\b/, 'concierto'],
  [/\bstand[\s-]?up\b|\bcomediantes?\b/, 'comedia'],
];
const isTheatre = (venue?: string | null) => VENUE_THEATRE.test(foldText(venue ?? ''));

/** The title without the hall many repeat in it: "… | Parque Ciudad Empresarial". */
function ownTitle({ title, venue }: TicketplusListing): string {
  // A short name ("GAM") would be cut out of the middle of a word.
  if (!venue || venue.length < 6) return title;
  const at = title.toLowerCase().indexOf(venue.toLowerCase());
  return at < 0 ? title : `${title.slice(0, at)} ${title.slice(at + venue.length)}`;
}

/**
 * What the listing says it is in its own words: the discipline the seller
 * states, a film's credits, the title. Null when it says nothing.
 *
 * Exported apart from the rest because it is all that can still be read off a
 * row already stored, where the page and its shelves are gone — see
 * prisma/recategorize-shows.ts.
 */
export function ticketplusStatedCategory(listing: TicketplusListing): EventCategory | null {
  const discipline = disciplineCategory(listing);
  if (discipline) return discipline;
  if (describesFilm(listing.description)) return 'cine';
  const title = ownTitle(listing);
  // "Tocata" is the Chilean word for a gig.
  if (/\btocatas?\b/i.test(title)) return 'concierto';
  // A class is one whatever it teaches: "Taller inicial de Impro teatral".
  if (/^\s*(?:taller|curso)\b/i.test(title)) return 'curso-taller';
  const kinds = known(normalizeEventCategories(title));
  const said = isTheatre(listing.venue)
    ? kinds.find((kind) => THEATRE_TITLE_KINDS.includes(kind))
    : kinds[0];
  return said ?? null;
}

// Shelves that hold one kind of event, most telling first.
const SHELF_KINDS: [RegExp, EventCategory][] = [
  [shelf('musica|conciertos'), 'concierto'],
  [shelf('cine'), 'cine'],
  [shelf('stand up y shows|stand up'), 'comedia'],
  [shelf('deportes?|futbol|basquetbol|rugby'), 'deportes'],
  [shelf('congresos y charlas'), 'charla'],
  [shelf('exposiciones'), 'exposicion'],
  [shelf('familiar'), 'familia'],
  [shelf('fiestas'), 'fiesta-y-vida-nocturna'],
  [shelf('teatros'), 'obra-de-teatro'],
];

const SHOWS_SHELF = shelf('conciertos y espectaculos');
const FESTIVALS_SHELF = shelf('festivales');
const THEATRES_SHELF = shelf('teatros');
/** A network of small theatres; its halls also programme stand-up and milongas. */
const THEATRE_NETWORK_SHELF = shelf('red salas de teatro');

function shelfCategories(shelves: string): EventCategory[] {
  // Bands on one bill. The theatre festivals carry "Teatros" as well.
  if (
    !shelf('musica|conciertos').test(shelves) &&
    SHOWS_SHELF.test(shelves) &&
    FESTIVALS_SHELF.test(shelves) &&
    !THEATRES_SHELF.test(shelves)
  ) {
    return ['concierto', 'festival'];
  }
  const kind = firstMatch(SHELF_KINDS, shelves);
  return kind ? [kind] : [];
}

// What a Ticketplus listing calls itself when it is a club night. The platform
// sells for venues whose whole programme is parties titled in a house idiom
// ("RUMBA Full Ultrabailable", "MARTES SE SALE! (+21)") that the general
// taxonomy has no reason to know. Kept local to this adapter so the shared
// vocabulary stays driven by what venues actually publish.
const TITLE_NIGHTLIFE =
  /\b(?:ultrabailable|bailable|full\s+dance|reggaeton|after\s?party|carrete|dj|matine)\b/;
/** "(+21)": an age limit, which a club prints on its parties — and a few gigs. */
const TITLE_AGE_LIMIT = /\(\+\s*\d{2}/;
const VENUE_NIGHTLIFE = /\b(?:club|disco|discotheque|pub|bar)\b/;

/** A beer festival, which has a band and is not a concert. */
const TITLE_BEER_FESTIVAL = /bierfest|oktoberfest/;

// A planetarium projects on its dome whatever the session is set to. "Órbita
// Sonora" plays a Radiohead album there; nobody is on stage.
const VENUE_PLANETARIUM = /\bplanetario\b/;

// Chilean venues say what they are in their own name — a Sala or a Centro
// Cultural stages work, a Gimnasio hosts sport, an Expo Center holds fairs. Read
// in order, most specific first, because "Coliseo" is a theatre while "Coliseo
// Deportivo" is not.
const VENUE_NAME_KINDS: [RegExp, EventCategory][] = [
  [/gimnasio|estadio|coliseo deportivo|cancha|hipodromo|centro deportivo/, 'deportes'],
  [/expo|feria|centro de convenciones|riesco/, 'exposicion'],
  [/museo|galeria|planetario|biblioteca/, 'exposicion'],
  [
    /teatro|sala|centro cultural|matucana|nave|detuch|anfiteatro|espacio|casa viva/,
    'obra-de-teatro',
  ],
  [/hotel|restaurante|vina |vinedo|bodega/, 'gastronomia'],
];

// The same question asked of the title — season tickets and club memberships
// name their sport, fairs their fair.
const TITLE_KINDS: [RegExp, EventCategory][] = [
  [
    /\babonos?\b|socio abonado|atletico|basquet|basket|futbol|rugby|\bcopa\b|torneo|deportivo|\bcorrida\b|maraton|running|trail/,
    'deportes',
  ],
  [/\bexpo|feria|congreso|summit|\bprint/, 'exposicion'],
  [/devops|hackathon|\bdev\b|\bit\b|software|digital|\btech/, 'tecnologia'],
  // A fonda is the Fiestas Patrias fair — days of food, cueca and stalls.
  [/\bfonda\b|fiestas patrias|dieciocher/, 'festival'],
  [/\bball\b|\bkiki\b|vogue/, 'fiesta-y-vida-nocturna'],
  [/\btango\b|\bcancion\b|\bcanto\b|folclor|cueca|\bcoro\b|orquesta/, 'concierto'],
  [/degustacion|\bcata\b|gastronom|\bwine\b|cerveza|\bbistro\b/, 'gastronomia'],
];

function firstMatch(kinds: [RegExp, EventCategory][], text: string): EventCategory | undefined {
  return kinds.find(([re]) => re.test(text))?.[1];
}

/**
 * The categories of one listing, strongest signal first. Empty when nothing in
 * it, on its shelves or in our catalogue says what it is; the hall's other
 * listings answer then, see `ticketplusFillFromVenue`.
 */
export function ticketplusCategories(listing: TicketplusListing): EventCategory[] {
  const title = foldText(listing.title);
  const venue = foldText(listing.venue ?? '');
  const shelves = listing.shelves ?? '';
  const venueCategories = listing.venueCategories ?? [];

  // 1. What it calls itself, then what its seller filed it as.
  const stated = ticketplusStatedCategory(listing);
  if (stated) return [stated];
  const filed = shelfCategories(shelves);
  if (filed.length > 0) return filed;

  // 2. A club night by its title, a dome by its hall — both before the
  //    description, which for either is mostly about the music being played.
  if (TITLE_NIGHTLIFE.test(title)) return ['fiesta-y-vida-nocturna'];
  if (TITLE_BEER_FESTIVAL.test(title)) return ['gastronomia'];
  if (VENUE_PLANETARIUM.test(venue)) return ['exposicion'];

  // 3. A hall that does one thing, by its name or by our catalogue, then the
  //    opening of the description. "Teatro" is not one of those names, and a
  //    "Fundación" with a hall is not running a charity event.
  const named = known(normalizeEventCategories(listing.venue)).find(
    (kind) => kind !== 'obra-de-teatro' && kind !== 'beneficencia'
  );
  if (named) return [named];
  const opening = listing.description?.slice(0, CATEGORY_DESCRIPTION_CHARS);
  const [described] = isTheatre(venue)
    ? [firstMatch(THEATRE_DESCRIPTION_KINDS, foldText(opening ?? ''))]
    : known(
        eventCategoriesFrom({
          description: opening,
          venueCategories: venueCategories.filter((kind) =>
            (SINGLE_PURPOSE_VENUE_KINDS as readonly string[]).includes(kind)
          ),
        })
      );
  if (described) return [described];

  // 4. Guesses, from here on.
  if (TITLE_AGE_LIMIT.test(listing.title)) return ['fiesta-y-vida-nocturna'];
  const titled = firstMatch(TITLE_KINDS, title);
  if (titled) return [titled];
  if (THEATRE_NETWORK_SHELF.test(shelves)) return ['obra-de-teatro'];
  // A name and a date under "concerts and shows", with not one word about a
  // show: how a band's gig is listed ("Ill Niño", Teatro Cariola).
  if (SHOWS_SHELF.test(shelves)) return ['concierto'];

  const [programmed] = known(eventCategoriesFrom({ venueCategories }));
  if (programmed) return [programmed];
  return VENUE_NIGHTLIFE.test(venue) ? ['fiesta-y-vida-nocturna'] : [];
}

/**
 * A venue key that survives how Ticketplus writes the same hall twice —
 * "Hilaria" and "Hilaria, Santiago", "Club Subterraneo" and "Club Subterráneo".
 * Grouping on this is what lets one venue's decided events name its undecided
 * ones.
 */
export function ticketplusVenueKey(venue: string): string {
  return (
    foldText(venue)
      .replace(/,?\s*(santiago( de chile)?|chile|region metropolitana)\s*$/, '')
      .replace(/\s*\(.*\)\s*$/, '')
      // "Distrito 04" and "Distrito 4" are one restobar.
      .replace(/\b0+(\d)/g, '$1')
      .trim()
  );
}

/**
 * Events the cascade could not name are given the category their own venue
 * mostly programmes — a hall whose other fifteen listings are all plays is
 * putting on a play. This reads the answer off the batch in hand rather than
 * guessing, so it only fires where the venue has already been decided elsewhere.
 * Whatever is still unnamed afterwards falls to the venue's name.
 */
export function ticketplusFillFromVenue<
  Listing extends { venue?: string | null; categories?: string[] | null },
>(shows: Listing[]): Listing[] {
  const byVenue = new Map<string, Map<string, number>>();
  for (const s of shows) {
    const category = s.categories?.[0];
    if (!s.venue || !category || category === 'otros') continue;
    const key = ticketplusVenueKey(s.venue);
    const tally = byVenue.get(key) ?? new Map<string, number>();
    tally.set(category, (tally.get(category) ?? 0) + 1);
    byVenue.set(key, tally);
  }

  for (const s of shows) {
    if (s.categories?.length) continue;
    const tally = s.venue ? byVenue.get(ticketplusVenueKey(s.venue)) : undefined;
    const [best] = tally ? [...tally.entries()].sort((a, b) => b[1] - a[1]) : [];
    const category = best?.[0] ?? firstMatch(VENUE_NAME_KINDS, foldText(s.venue ?? ''));
    if (category) s.categories = [category];
  }

  return shows;
}
