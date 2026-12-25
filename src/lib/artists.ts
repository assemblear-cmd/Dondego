import { isAggregator } from '@/lib/places';
import { showSlug } from '@/lib/show-slug';
import { dateKeyRange, santiagoDateKey } from '@/lib/weekend';

// Who is playing, as a page of their own: /artistas/<slug>.
//
// "Entradas Pixies Santiago" is a search with an artist's name in it, and the
// ticketing platforms answer it one seller at a time. The catalogue already
// holds every date from all of them; it just had no address that gathers them
// under the name.
//
// No source hands over a performer as a field we store, so the name is read
// out of the title — which works because of who writes the titles. A ticketing
// platform leads with the act and then says the rest:
//
//   "Pixies - en Movistar Arena"          PuntoTicket
//   "Ed Sheeran - Loop Tour 2026"         Ticketmaster
//   "ZAYN @ Movistar Arena"               Songkick
//   "JAZE ★ JUEVES 12 NOVIEMBRE ★ Club…"  Ticketplus
//
// A venue's own programme does not ("Bach Santiago 56 | 2026", "Audiciones
// Orquesta Filarmónica"), so only platform listings are read, and only the
// kinds of night that are billed by who is on stage: concerts and comedy.
//
// The reading is deliberately strict. A page for "Concierto Navideño" or
// "Martes se sale!" is worse than no page, so a title that does not look like
// a name gives none, and a real artist behind an unusual title is simply left
// without a page until a plainer listing names them. Nothing is stored; like
// the places, an artist exists for as long as a listing says so.

/** The kinds of listing that are billed by their performer. */
export const ARTIST_CATEGORIES: readonly string[] = ['concierto', 'comedia'];

/** Lowercase, accents removed, punctuation flattened to single spaces. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Where the act's name stops and the rest of the title begins: a dash or a
 * slash with room around it, a colon, the tour's year, or one of the marks the
 * platforms set between the two. A mark inside a word ("blink-182", "AC/DC",
 * "Kase.O") is part of a name.
 */
const SEPARATOR = /\s[-–—/]\s|:\s|\s20\d\d(?=\s|$)|\s*[@★•|🎵«»"“”]\s*/u;

/** What follows a name without any mark: "Ariztía en Concierto", "Pipa Barbato en Chile". */
const TRAILING_WORDS =
  /\s+(en\s+(concierto|vivo|chile|santiago|caupolic[aá]n|movistar arena|jazz club|(el\s+)?teatro\s.*)|live)\s*$/i;

/**
 * A title with any of these in it is a format, not a billing — whoever plays a
 * tribute night, a Candlelight or a symphonic "Undertale" is not the name on
 * the poster, and the name on the poster is not who plays. A New Year's party
 * is sold under its own name too: "RELOAD 2027 - Año Nuevo Club Hípico". "Órbita
 * Sonora" is the planetarium's series of albums played under the dome.
 *
 * "Gran Sala Sinfónica" is a hall, though, and says nothing about the night.
 */
const NOT_A_BILLING =
  /\b(tributo|tribute|candlelight|(?<!sala )sinfonic[oa]|symphonic|homenaje|dance cover|orbita sonora|festival|\w*fest|ano nuevo|ciclo|temporada|gala|audiciones|xperience|experience)\b/;

/**
 * Words no act is called. Found in what is left after the cut, they mean the
 * title opened with a description: "Concierto especial", "Fechas con fila",
 * "Martes se sale!", "Inundaremos presenta".
 */
const NOT_A_NAME =
  /\b(conciertos?|tour|gira|chile|santiago|vol|fechas|presenta|visita|canta|noche|navidad|navideno|cierre|invitados|anos|aniversario|legado|vivo|musica|show|entradas|fonda|fiesta|full|ultrabailable|hitz|lanzamiento|concert|requiem|por|arena|teatro|estadio|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/;

/**
 * A club's standing night, billed under its own name when nobody in particular
 * is announced: "JAZZ CLUB 🎵 MIÉRCOLES 23 DICIEMBRE".
 */
const HOUSE_NIGHTS: readonly string[] = [
  'jazz club',
  'jam session',
  'jam sessions',
  'open mic',
  'karaoke',
];

/** Longer than this and it is a sentence: "La Oreja de Van Gogh" is five words. */
const MAX_NAME_WORDS = 5;

/**
 * The act a title is billed under, in the source's own spelling, or null when
 * the title does not open with one.
 */
export function artistName(title: string): string | null {
  // Decoration in front of a title ("⭐️ PEDRO PASTOR en CHILE") is not part of it.
  const text = title
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}«"“]+/u, '')
    .trim();
  if (NOT_A_BILLING.test(fold(text))) return null;

  const cut = text.search(SEPARATOR);
  // A title that opens with a mark has nothing in front of it to be a name.
  if (cut === 0) return null;
  const name = (cut < 0 ? text : text.slice(0, cut))
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(TRAILING_WORDS, '')
    .trim();

  const folded = fold(name);
  if (folded.length < 2 || NOT_A_NAME.test(folded) || HOUSE_NIGHTS.includes(folded)) return null;
  // Several acts on one bill are not one artist, and which of them the night
  // belongs to is not ours to pick. A comma is a list too, or a sentence.
  if (/\s\+\s|,/.test(name)) return null;
  // Counted as written: "A.N.I.M.A.L." is one word, not six.
  if (name.split(' ').length > MAX_NAME_WORDS) return null;
  // Cut off mid-phrase: "Lanzamiento de", "Homenaje a".
  if (/\b(de|del|a|al|y|con|la|el)$/.test(folded)) return null;
  return name;
}

export type ArtistRef = { slug: string; name: string };

type Dates = { startsAt: Date | null; endsAt?: Date | null };
/** The genre in the seller's own words, when it states one. */
type Genre = { sourceGenre?: string | null };

/**
 * Longer than any one night and shorter than two. The longest party in the
 * catalogue runs 13 hours; a listing for two evenings ends 22 to 24 hours after
 * it starts, since its last day is stored at the hour the doors open.
 */
const SECOND_EVENING_MS = 18 * 60 * 60 * 1000;

/**
 * Whether a listing for more than one evening is a production rather than an
 * act, its title the title of a work.
 *
 * Our own categories cannot say: Ticketplus states no genre, and the plays,
 * films and planetarium sessions it sells end up filed as concerts. "RADIOHEAD:
 * IN RAINBOWS - ORBITA SONORA" is seven weeks of an album played under a dome,
 * and a page saying that Radiohead are coming would be false.
 *
 * Where the seller does state one, several days are several nights: "Karol G",
 * Urbano, four evenings at the Estadio Nacional.
 */
function isProduction({ startsAt, endsAt, sourceGenre }: Dates & Genre): boolean {
  if (!startsAt || !endsAt || sourceGenre) return false;
  return endsAt.getTime() - startsAt.getTime() > SECOND_EVENING_MS;
}

/** The fields of a listing that say who is on. */
export type ArtistShow = Dates &
  Genre & {
    id: string;
    title: string;
    categories: readonly string[];
    theater: { categories?: string[] };
  };

type Billing = Omit<ArtistShow, 'id'>;

/** Who a listing is billed under, or null when it does not say. */
export function artistOf(show: Billing): ArtistRef | null {
  if (!isAggregator(show.theater.categories) || isProduction(show)) return null;
  if (!show.categories.some((category) => ARTIST_CATEGORIES.includes(category))) return null;

  const name = artistName(show.title);
  if (!name) return null;
  const slug = showSlug(name);
  return slug.length < 2 ? null : { slug, name };
}

/**
 * The same answer in the terms structured data wants. A musical act is a
 * MusicGroup whether it is a band or one person — schema.org says so in as
 * many words — and whoever is billed on a comedy night is a Person.
 */
export function performerOf(show: Billing): { name: string; type: 'MusicGroup' | 'Person' } | null {
  const artist = artistOf(show);
  if (!artist) return null;
  const music = show.categories.some((category) => category === 'concierto');
  return { name: artist.name, type: music ? 'MusicGroup' : 'Person' };
}

export type Artist<T> = { slug: string; name: string; shows: T[] };

/** "Pipa Barbato" over "PIPA BARBATO" or "pipa barbato", when a source wrote it so. */
function isMixedCase(name: string): boolean {
  return name !== name.toUpperCase() && name !== name.toLowerCase();
}

/** The spelling most listings use; between equals, the one that is not shouted. */
function bestSpelling(names: Map<string, number>): string {
  let best = '';
  let bestCount = 0;
  names.forEach((count, name) => {
    const better =
      count > bestCount || (count === bestCount && isMixedCase(name) && !isMixedCase(best));
    if (better) {
      best = name;
      bestCount = count;
    }
  });
  return best;
}

/**
 * Every artist the given listings bill, the one with most dates first.
 *
 * One concert is usually listed more than once — by the platform selling it
 * and by the ones that only announce it. Under an artist that is one date, so
 * a second listing on the same Santiago day is dropped. A row from a seller is
 * kept over one from a listings site, since it is the one with a price on it.
 */
export function groupArtists<T extends ArtistShow>(shows: readonly T[]): Artist<T>[] {
  type Bucket = { names: Map<string, number>; days: Set<string>; shows: T[] };
  const buckets = new Map<string, Bucket>();

  const sellersFirst = [...shows].sort(
    (a, b) =>
      Number(!a.theater.categories?.includes('ticketera')) -
      Number(!b.theater.categories?.includes('ticketera'))
  );
  for (const show of sellersFirst) {
    const ref = artistOf(show);
    if (!ref) continue;
    const bucket: Bucket = buckets.get(ref.slug) ?? { names: new Map(), days: new Set(), shows: [] };
    buckets.set(ref.slug, bucket);
    bucket.names.set(ref.name, (bucket.names.get(ref.name) ?? 0) + 1);

    const day = show.startsAt ? santiagoDateKey(show.startsAt) : show.id;
    if (bucket.days.has(day)) continue;
    bucket.days.add(day);
    bucket.shows.push(show);
  }

  const artists: Artist<T>[] = [];
  buckets.forEach((bucket, slug) => {
    artists.push({
      slug,
      name: bestSpelling(bucket.names),
      shows: bucket.shows.sort(
        (a, b) =>
          (a.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (b.startsAt?.getTime() ?? Number.MAX_SAFE_INTEGER)
      ),
    });
  });

  return artists.sort(
    (a, b) => b.shows.length - a.shows.length || a.name.localeCompare(b.name, 'es')
  );
}

/**
 * When a date stops being one an artist has coming up: at the end of its day in
 * Santiago, or later if it runs past midnight. A concert that began an hour ago
 * is still tonight's, and that is the hour it is looked up most.
 *
 * Null when no start is known: there is nothing to measure it against.
 */
export function dateOverAt({ startsAt, endsAt }: Dates): Date | null {
  if (!startsAt) return null;
  const midnight = dateKeyRange(santiagoDateKey(startsAt)).endExclusive;
  return endsAt && endsAt > midnight ? endsAt : midnight;
}

/** Whether a listing is still one to announce. */
export function isDateAhead(show: Dates, now: Date): boolean {
  // Most of the catalogue has not begun, and needs no calendar to say so.
  if (!show.startsAt || show.startsAt >= now) return true;
  const over = dateOverAt(show);
  return over == null || over > now;
}

/** The address of an artist's page. */
export function artistPath(slug: string): string {
  return `/artistas/${slug}`;
}
