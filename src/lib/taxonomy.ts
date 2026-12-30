// Canonical category taxonomy for the scraped theater/events aggregator.
//
// Both events (Show) and locations (Theater) can belong to SEVERAL categories at
// once, so each is persisted as a String[] of the slugs defined here. These slugs
// are the stable, language-neutral keys that drive DB sorting and the user-facing
// search/filter on /teatros. Human-readable labels (es/en) live in the i18n
// dictionaries keyed by slug — this file is the single source of truth for the
// slugs themselves, shared by the seed, the scrapers and the data layer.
//
// NOTE: an unrelated Eventbrite-style set used to live in src/lib/categories.ts
// and was read off Event.category, which this taxonomy writes. The two shared
// no slugs, so the labels came out as raw slugs; that module has been removed
// and these are now the product's only categories.
//
// Slugs are Spanish (matching the venue categories already in the seed). The
// trailing comment on each line is the Russian gloss from the product spec.

// ---- Event categories (Show.categories) -----------------------------------
export const EVENT_CATEGORIES = [
  'concierto', //           концерт
  'festival', //            фестиваль
  'exposicion', //          выставка
  'charla', //              лекция
  'obra-de-teatro', //      театральная постановка
  'evento-interactivo', //  интерактивное мероприятие
  'comedia', //             комедия / стендап
  'fiesta-y-vida-nocturna', // вечеринка / ночная жизнь
  'networking', //          нетворкинг / meetup
  'negocios', //            бизнес
  'tecnologia', //          технологии
  'gastronomia', //         еда и напитки
  'curso-taller', //        курс / мастер-класс
  'salud-y-bienestar', //   здоровье и wellness
  'deportes', //            спорт
  'familia', //             семейные / дети
  'cine', //                кино
  'beneficencia', //        благотворительность
  'religion-espiritualidad', // религия / духовность
  'otros', //               другие
  'english', //             на английском (язык, а не вид — см. ENGLISH_CATEGORY)
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

/**
 * The one category that is not a kind of event. A film, a talk and an
 * exhibition can all be in English, so it is always held next to the kind and
 * never in place of it, and always last: whatever draws a listing by its first
 * category goes on drawing the film as a film.
 *
 * It is not stored on a scraped row. `src/lib/event-language.ts` reads it off
 * the listing each time one is loaded (see `finalEventCategories` in
 * src/lib/data/shows.ts), so a better rule corrects the whole catalogue at
 * once. An organizer can also pick it by hand.
 */
export const ENGLISH_CATEGORY = 'english' satisfies EventCategory;

/** What a listing is, leaving out the language it is in. */
export function kindsOf<T extends string>(categories: readonly T[]): T[] {
  return categories.filter((category) => category !== ENGLISH_CATEGORY);
}

export function isEventCategory(value: unknown): value is EventCategory {
  return typeof value === 'string' && (EVENT_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Every category a listing is filed under: the slugs it declares that this
 * taxonomy knows, or "otros" when it declares none of them.
 *
 * One rule, for the whole site — see `inEventCategory` below.
 */
export function listedCategories(categories: readonly string[]): EventCategory[] {
  const known = [...new Set(categories.filter(isEventCategory))];
  return known.length > 0 ? known : ['otros'];
}

/**
 * Whether a listing belongs under a category. Every count printed beside a
 * category and every page filtered to one has to ask this same question: a
 * number in a chip is a promise about the page behind it, and the two drift
 * apart the moment one side invents its own rule. A raw
 * `categories.includes(slug)` is the rule that drifts — it files nothing under
 * "otros", while every counter files the listings that declare no known
 * category there, so the chip counted events its own page could not show.
 */
export function inEventCategory(categories: readonly string[], category: EventCategory): boolean {
  return listedCategories(categories).includes(category);
}

// ---- Location categories (Theater.categories) -----------------------------
export const LOCATION_CATEGORIES = [
  'teatro', //              театр
  'sala-de-conciertos', //  концертный зал
  'museo', //               музей
  'universidad', //         университет
  'bar', //                 бар
  'club', //                клуб
  'club-de-comedia', //     комедийный клуб / stand-up
  'cine', //                кинотеатр / кинозал
  'estadio', //             стадион
  'centro-deportivo', //    спортивный центр
  'hipodromo', //           ипподром
  'centro-cultural', //     культурный центр
  'biblioteca', //          библиотека
  'galeria', //             галерея
  'restaurante', //         ресторан
  'oficina', //             офис
  'edificio', //            здание
  'arena', //               арена
  'sala-de-eventos', //     event hall / venue
  'centro-de-convenciones', // конференц-центр
  'ticketera', //           ticketing platform
  'plataforma-cultural', //  cultural listings platform
  'productora', //          event producer / organizer
  'hotel', //               отель
  'parque', //              парк
  'centro-comercial', //    торговый центр
  'colegio', //             школа / колледж
  'otros', //               другие
] as const;
export type LocationCategory = (typeof LOCATION_CATEGORIES)[number];

// Keyword → event category. Sources expose a single, messy genre/discipline label
// (a GAM discipline, a The-Events-Calendar term, "teatro", "Ópera", "Danza"…);
// this maps that onto our controlled vocabulary. Performing-arts stage forms
// (theater, opera, ballet, dance, circus, puppetry) all collapse to
// `obra-de-teatro`, which is the dominant category for these venues — tune here
// if a finer split is ever needed.
const EVENT_KEYWORDS: [RegExp, EventCategory][] = [
  // "Grandes estrellas" is Teatro Municipal's own series label for the visiting
  // soloists it programmes — a recital season, not a stage production.
  [/concier|recital|sonata|m[úu]sica|musical|sinf[óo]nic|orquesta|c[áa]mara|\bjazz\b|\brock\b|\bpop\b|coral|grandes\s+estrellas|\bin\s+concert\b|candlelight/i, 'concierto'],
  [/festival/i, 'festival'],
  // "muestra" only as the noun: "una muestra de fotografía", never the verb in
  // "una comedia que muestra cómo…", which is how plays became exhibitions.
  [/(?<!cuadros\s+de\s+una\s+)exposici[óo]n|exhibici[óo]n|\bmuestras?\s+(?:de\s+)?(?:arte|artes|fotograf|pintura|cine|colectiva|itinerante|internacional)|galer[íi]a|artes?\s*visuales|pintura|fotograf[íi]a\b|fotogr[áa]fic|fot[óo]graf[oa]s?\b|ilustraci[óo]n|ilustrad|dise[ñn]ador|mes\s+del\s+dise[ñn]o|feria\s+(?:de\s+)?(?:arte|libro|dise[ñn]o|editorial|discos)|\bart\s+stgo\b/i, 'exposicion'],
  [/charla|conferencia|seminario|conversatorio|coloquio|lectura|ponencia|clase\s*magistral|lanzamiento\s+de\s+libro|presentaci[óo]n\s+de\s+libro|ideas?\s+y\s+pensamiento|convocatoria|\btalk\b|keynote|\blibros?\b|\bnovelas?\b|literari|conversaci[óo]n/i, 'charla'],
  [/interactiv|immersiv|inmersiv|experiencia|instalaci[óo]n|laboratorio|juegos?\s+de\s+mesa|b[úu]squeda\s+del\s+tesoro/i, 'evento-interactivo'],
  [/teatro|obras?\s+(?:de\s+)?teatro|obra\s+de\s+danza|drama|esc[ée]nic|[óo]pera|ballet|danza|circo|t[íi]teres/i, 'obra-de-teatro'],
  [/stand[\s-]?up|comedy|comediante|humor|\bimpro\b|improvisaci[óo]n/i, 'comedia'],
  [/\bparty\b|fiesta|nightlife|discoteca|club\s+night|\btechno\b|afterwork|after\s+office|\bmixer\b|\bdj\s+set\b/i, 'fiesta-y-vida-nocturna'],
  [/networking|meetup|language\s+exchange|intercambio|alumni|make\s+new\s+friends|comunidad|community/i, 'networking'],
  [/business|professional|\bmba\b|finance|finanzas|emprend|startup|corporate|empresa|negocios|pyme|marketing|ventas/i, 'negocios'],
  // Spanish first: "tecnología" never contained the English "tech" stem, which
  // is why tech events landed in `otros` (or, with the old unanchored /ai/,
  // anywhere a word merely contained "ai").
  [/tecnolog|\btech\b|technolog|inform[áa]tic|digital|inteligencia\s+artificial|\bia\s+generativa\b|machine\s+learning|deep\s+learning|\bdata\s+science\b|big\s+data|software|hardware|programaci[óo]n|\bcoding\b|\bdev(?:ops|eloper)?\b|hackathon|blockchain|cripto|crypto|ciberseguridad|cybersecurity|\bcyber\b|videojuegos?|\bgaming\b|realidad\s+(?:virtual|aumentada)|rob[óo]tica|\bno[\s-]?code\b|science\s*&\s*technology/i, 'tecnologia'],
  [/\bfood\b|drink|wine|\bvinos\b|\bvino\s+(?:tinto|blanco|chileno)|(?:de|con|y)\s+vino\b|queso|pizzeria|gastronom|degustaci[óo]n|restaurante|cocina/i, 'gastronomia'],
  // No bare "training": a run club's "THURSDAY RUN TRAINING" is a workout, and
  // filing it as a course put it under the Intelectual collection.
  [/workshop|\bclass\b|\bclases?\b|curso|certificaci[óo]n|taller|bootcamp|masterclass/i, 'curso-taller'],
  [/health|wellness|medical|mind\s+and\s+body|salud|bienestar|yoga|meditaci[óo]n/i, 'salud-y-bienestar'],
  // How a run club words itself — "5K RUN", "HIIT", "corre" — as well as the
  // names of the sports.
  [/sport|deport|marathon|marat[óo]n|running|\brun\b|\brunners?\b|\b(?:5|10|21|42)\s?k\b|\bhiit\b|\bcorre\b|corrida|\btrail\b|f[úu]tbol|voleibol|b[áa]squetbol|\brugby\b|fitness|crossfit|\bformula\s*1\b|\bf1\b|\brace\b/i, 'deportes'],
  // Who the event is *for*, not who is in it. A bare `niñ` stem matched "el niño
  // que descubre su virilidad" in a synopsis and filed an adults-only play under
  // family; "para toda la familia" — how listings actually word it — was missed
  // by the old `familiar` stem.
  [/family|\bkids\b|para\s+(?:toda\s+la\s+)?famili|\bfamiliar(?:es)?\b|infantil|niños?\s+y\s+niñas|para\s+niñ|colegio|school|cuentacuentos|narraci[óo]n\s+oral/i, 'familia'],
  [/cinema|\bcine\b|cinemat|\bfilm|pel[ií]cula|cortometraje|documental|ficha\s+t[ée]cnica/i, 'cine'],
  [/charity|causes|benefic|fundaci[óo]n|fraternal|solidari/i, 'beneficencia'],
  [/relig|spiritual|espiritual|\bdios\b|\biglesia\b|cristian/i, 'religion-espiritualidad'],
];

// Normalize a raw source label into one or more controlled event slugs. Returns
// at least one slug; falls back to `otros` when nothing matches (or the label is
// empty). The scraper defaults `category` to "teatro" for theater sources, so a
// missing label still resolves to `obra-de-teatro` in practice.
/**
 * schema.org Event subtypes → our vocabulary. Sources that mark up their
 * events properly tell us what they are; before this, every generically
 * scraped event was labelled "teatro" and landed in `obra-de-teatro`
 * regardless of its actual topic.
 */
const SCHEMA_TYPE_CATEGORIES: [RegExp, EventCategory][] = [
  [/musicevent/i, 'concierto'],
  [/theaterevent|danceevent|operaevent/i, 'obra-de-teatro'],
  [/comedyevent/i, 'comedia'],
  [/screeningevent/i, 'cine'],
  [/festival/i, 'festival'],
  [/exhibitionevent|visualartsevent/i, 'exposicion'],
  [/educationevent|literaryevent/i, 'charla'],
  [/businessevent/i, 'negocios'],
  [/sportsevent/i, 'deportes'],
  [/childrensevent/i, 'familia'],
  [/foodevent/i, 'gastronomia'],
  [/socialevent/i, 'fiesta-y-vida-nocturna'],
];

export function schemaTypeCategories(types: readonly string[]): EventCategory[] {
  const hits = new Set<EventCategory>();
  for (const type of types) {
    for (const [re, slug] of SCHEMA_TYPE_CATEGORIES) {
      if (re.test(type)) hits.add(slug);
    }
  }
  return [...hits];
}

/**
 * What a venue *is* tells you what it programmes. Used only after every text
 * signal has come up empty: a listing off a theater's own site with an
 * uninformative title is a stage show far more often than it is "other".
 *
 * Order is priority — the first location category a venue holds decides. A
 * venue that is both an arena and a stadium (Movistar Arena, Estadio Nacional)
 * fills its calendar with concerts, so `arena` is ranked above `estadio`.
 * Deliberately absent: `centro-cultural`, `plataforma-cultural`, `ticketera`,
 * `productora`, `sala-de-eventos`, `parque` and the rest — they host anything,
 * so they say nothing about a particular event.
 */
const VENUE_KIND_EVENT_CATEGORY: [LocationCategory, EventCategory][] = [
  ['cine', 'cine'],
  ['centro-deportivo', 'deportes'],
  ['hipodromo', 'deportes'],
  ['teatro', 'obra-de-teatro'],
  ['sala-de-conciertos', 'concierto'],
  ['arena', 'concierto'],
  ['estadio', 'deportes'],
  ['club-de-comedia', 'comedia'],
  ['club', 'fiesta-y-vida-nocturna'],
  ['bar', 'fiesta-y-vida-nocturna'],
  ['museo', 'exposicion'],
  ['galeria', 'exposicion'],
  ['biblioteca', 'charla'],
  ['restaurante', 'gastronomia'],
  ['universidad', 'charla'],
];

/**
 * The event category a venue's own programming falls back to, or undefined when
 * the venue is too general to imply one.
 */
export function venueKindCategory(categories: readonly string[] = []): EventCategory | undefined {
  return VENUE_KIND_EVENT_CATEGORY.find(
    ([kind]) =>
      categories.includes(kind) &&
      // A sports facility that is one of several things a venue runs says
      // nothing about its cultural programme.
      (!SPORT_VENUE_KINDS.includes(kind) || categories[0] === kind)
  )?.[1];
}

/**
 * Venues that only do one thing. A cinema shows films whatever their synopses
 * happen to mention, so for these the venue outranks description prose — which
 * is otherwise how a thriller with a score became a concert and a comedy that
 * "muestra" something became an exhibition.
 *
 * Everything else in VENUE_KIND_EVENT_CATEGORY stays a last resort: a theater
 * also hosts concerts, a cultural centre hosts anything.
 */
export const SINGLE_PURPOSE_VENUE_KINDS: LocationCategory[] = [
  'cine',
  'centro-deportivo',
  'hipodromo',
  // A stand-up room programmes stand-up, whatever a given set is billed as.
  'club-de-comedia',
];

function decisiveVenueCategory(categories: readonly string[] = []): EventCategory | undefined {
  // Only what the venue is *first*. A municipality that lists a cultural
  // centre, a park and a sports centre is not a sports venue, and reading it
  // as one filed a painting retrospective under Deportes.
  const [first] = categories;
  const kind = SINGLE_PURPOSE_VENUE_KINDS.find((candidate) => candidate === first);
  return kind ? venueKindCategory([kind]) : undefined;
}

/**
 * What an event *is*, as opposed to what it is about. A synopsis is written to
 * sell a story, so its vocabulary is the story's: a play about a family facing
 * artificial intelligence is not a technology event, a film in which someone
 * gives private lessons is not a course. Across the whole opening the
 * description is therefore believed about form only — it does say "concierto",
 * "fiesta", "película". Topic it may state in its first breath ("Una jornada
 * sobre inteligencia artificial…"), which is where a listing that describes
 * itself does so and a plot has not started yet.
 */
const FORM_CATEGORIES: readonly EventCategory[] = [
  'concierto',
  'festival',
  'exposicion',
  'obra-de-teatro',
  'comedia',
  'fiesta-y-vida-nocturna',
  'cine',
];

/**
 * The little a hall's own name can say. "Teatro del Puente" and "Casa Comedia"
 * describe their programming; "CV Galería" hosting a disco night, "Iglesia de
 * San Ignacio" lending its nave to a tribute concert and "Fundación CorpArtes"
 * do not — those names filed a party under exhibitions, a pop tribute under
 * religion and a whole season under charity.
 */
/** How much of a description counts as its first breath. */
const DESCRIPTION_TOPIC_CHARS = 100;

const VENUE_NAME_CATEGORIES: readonly EventCategory[] = ['obra-de-teatro', 'cine', 'comedia'];

/** Kinds that only speak for a venue when they are the first thing it is. */
const SPORT_VENUE_KINDS: readonly LocationCategory[] = ['centro-deportivo', 'hipodromo', 'estadio'];

/**
 * Listing platforms that only index one kind of event, keyed by Theater.slug.
 *
 * A platform's own location categories say nothing (see above), and its
 * listings carry no genre label — Songkick titles are bare "Artist @ Venue"
 * lines — so without this every one of them lands in `otros`. Only add a source
 * here when its whole catalogue really is one category.
 */
const SOURCE_DEFAULT_EVENT_CATEGORY: Record<string, EventCategory> = {
  // Songkick indexes live music gigs and nothing else.
  'songkick-santiago': 'concierto',
};

export function sourceDefaultCategory(slug?: string | null): EventCategory | undefined {
  return slug ? SOURCE_DEFAULT_EVENT_CATEGORY[slug] : undefined;
}

/**
 * Only the opening of a description is reliably about the event itself; the
 * tail is venue boilerplate, ticket rules and sponsor lists, which is where
 * false keyword matches live.
 */
export const CATEGORY_DESCRIPTION_CHARS = 400;

/**
 * A film's credits on one line, the way an arthouse prints them under the
 * title: "(James Gray / 2026 / Estados Unidos / 115′)". On 29 December 2026
 * nine listings had such a line, all nine films, and /cine had none of them.
 */
const FILM_CREDITS_LINE =
  /\([^()/\n]+\/\s*(?:19|20)\d{2}\s*\/[^()/\n]+\/\s*\d{2,3}\s*(?:['’′´]|min)/i;

/**
 * Whether a description carries a film's credits: the "ficha técnica" with the
 * title the film was released under. A play has a ficha técnica too, but not an
 * original title. On 25 December 2026 thirteen listings of 881 had both, and all
 * thirteen were films.
 *
 * Asked of the whole text, not of its opening, because the credits come last —
 * after a synopsis that says "la música" of a cellist's life and "orquestada" of
 * a conspiracy, and never says "película".
 */
export function describesFilm(description?: string | null): boolean {
  if (!description) return false;
  if (FILM_CREDITS_LINE.test(description)) return true;
  return /ficha\s+t[ée]cnica/i.test(description) && /t[íi]tulo\s+original/i.test(description);
}

export type CategorySignals = {
  title?: string | null;
  /** Raw genre/discipline label from the source, when it has one. */
  category?: string | null;
  description?: string | null;
  venue?: string | null;
  keywords?: string | null;
  /** schema.org @type values, when the source publishes JSON-LD. */
  schemaTypes?: readonly string[];
  /** LOCATION_CATEGORIES of the source venue, for the last-resort fallback. */
  venueCategories?: readonly string[];
  /** Theater.slug of the source, for single-subject listing platforms. */
  sourceSlug?: string | null;
};

/**
 * The one categorisation rule, shared by the scrapers, the seed and the
 * re-categorisation script. Signals are read in descending order of how much
 * each is really about the event's kind — what the source states, then a
 * single-purpose venue, then the opening of the description, then where the
 * listing came from — and the first that answers wins. `otros` means every one
 * of them stayed silent.
 */
export function eventCategoriesFrom(signals: CategorySignals): EventCategory[] {
  // Ranked by how much the signal is actually *about* the event's kind, and
  // read in that order rather than pooled — a synopsis is prose written to sell
  // a story, so anything it says is worth less than what the source states, and
  // pooling let one stray word in it outvote the label above.

  // 0. A platform that lists one kind of event has answered before the listing
  //    is read. Songkick's titles are "Artist @ Venue", and reading them made a
  //    gig at Teatro Coliseo a stage play and one at Galería CIMA an exhibition.
  const fromPlatform = sourceDefaultCategory(signals.sourceSlug);
  if (fromPlatform) return [fromPlatform];

  // 1. What the source states about the event: its own genre label and the
  //    title. The venue's name is not part of this — see step 4.
  const stated = [signals.category, signals.title, signals.keywords].filter(Boolean).join(' \n ');
  const fromStated = [
    ...new Set([
      ...schemaTypeCategories(signals.schemaTypes ?? []),
      ...normalizeEventCategories(stated).filter((c) => c !== 'otros'),
    ]),
  ];
  if (fromStated.length > 0) return fromStated;

  // 2. A venue that only does one thing has already answered the question.
  const decisive = decisiveVenueCategory(signals.venueCategories);
  if (decisive) return [decisive];
  if (describesFilm(signals.description)) return ['cine'];

  // 3. The opening of the description — the last place an event describes
  //    itself, and the first place false matches live. Past its first
  //    sentence it is read for form only: see FORM_CATEGORIES.
  const fromDescription = [
    ...new Set([
      ...normalizeEventCategories(signals.description?.slice(0, DESCRIPTION_TOPIC_CHARS)),
      ...normalizeEventCategories(
        signals.description?.slice(0, CATEGORY_DESCRIPTION_CHARS)
      ).filter((c) => FORM_CATEGORIES.includes(c)),
    ]),
  ].filter((c) => c !== 'otros');
  if (fromDescription.length > 0) return fromDescription;

  // 4. The name of the hall, for the few kinds a name really gives away.
  const fromVenueName = normalizeEventCategories(signals.venue).filter((c) =>
    VENUE_NAME_CATEGORIES.includes(c)
  );
  if (fromVenueName.length > 0) return fromVenueName;

  // 5. Nothing in the listing said what it was. Ask what the venue programmes.
  const fromSource = venueKindCategory(signals.venueCategories);

  return fromSource ? [fromSource] : ['otros'];
}

/** A concert called one. */
export const CONCERT_BY_NAME = /concier|recital|tocata/i;

// A stage show called one. Bare "teatro" is left out on purpose: in a gig's
// listing it is the hall ("en el Teatro Coliseo"). A musical is one only as a
// noun — "el musical", or a label that says nothing else — since "espectáculo
// musical" and "noche musical" are concerts.
const STAGE_BY_NAME =
  /\b(?:obra|juego|pieza|montaje|espect[áa]culo)\s+(?:de\s+)?(?:teatr(?:o|al)|danza)\b|\bteatro\s+(?:musical|f[íi]sico|familiar|infantil|de\s+(?:sombras|t[íi]teres|marionetas|objetos))\b|dramaturg|puesta\s+en\s+escena|comedia\s+del\s+arte|[óo]pera\s+bufa|\b(?:el|un)\s+musical\b|^\s*musical\s*(?::|$)/im;

const COMEDY_BY_NAME = /stand[\s-]?up|comediante|\bchistes\b/i;

/**
 * Drops "concierto" where the music is an ingredient of something else.
 *
 * A play is sold on its "música en vivo" and a comedian promises "chistes,
 * historias, música": the word is there, a concert is not. So where a text names
 * the show's own form and never calls it a concert, the form is what it is.
 */
function withoutIncidentalMusic(label: string, hits: EventCategory[]): EventCategory[] {
  if (!hits.includes('concierto') || CONCERT_BY_NAME.test(label)) return hits;
  const form: EventCategory | null = STAGE_BY_NAME.test(label)
    ? 'obra-de-teatro'
    : COMEDY_BY_NAME.test(label)
      ? 'comedia'
      : null;
  return form ? [form, ...hits.filter((c) => c !== 'concierto' && c !== form)] : hits;
}

export function normalizeEventCategories(raw?: string | null): EventCategory[] {
  const label = (raw ?? '').trim();
  if (!label) return ['otros'];
  const hits = new Set<EventCategory>();
  for (const [re, slug] of EVENT_KEYWORDS) {
    if (re.test(label)) hits.add(slug);
  }
  return hits.size ? withoutIncidentalMusic(label, [...hits]) : ['otros'];
}
