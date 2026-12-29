import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { isEventCategory } from '@/lib/data/shows';
import { hasDirectLink, isRunUnderWay } from '@/lib/data/showQuery';
import { isNativeListedShow } from '@/lib/mobile/events';
import { listedShowHref } from '@/lib/event-href';
import { formatDayShort, formatShowTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import { creditParts } from '@/lib/event-organizer';
import type { EventCategory } from '@/lib/taxonomy';
import { santiagoDateKey } from '@/lib/weekend';
import { Tile } from './Tile';
import { TILE_GRID_CLASS, planTiles } from './tileLayout';

const DISPLAY_TZ = 'America/Santiago';
const LOCALE_TAGS: Record<string, string> = { es: 'es-CL', en: 'en-US' };

export const CATEGORY_GLYPHS: Record<EventCategory, string> = {
  concierto: 'M',
  festival: 'F',
  exposicion: 'E',
  charla: 'C',
  'obra-de-teatro': 'T',
  'evento-interactivo': '+',
  comedia: ':)',
  'fiesta-y-vida-nocturna': 'N',
  networking: 'NW',
  negocios: '$',
  tecnologia: '{}',
  gastronomia: 'G',
  'curso-taller': 'W',
  'salud-y-bienestar': 'S',
  deportes: 'D',
  familia: 'K',
  cine: 'P',
  beneficencia: 'B',
  'religion-espiritualidad': 'R',
  otros: '*',
  english: 'EN',
};

type TileShow = {
  id: string;
  title: string;
  startsAt: Date | null;
  endsAt?: Date | null;
  venue: string | null;
  categories: string[];
  priceText?: string | null;
  priceCents: number | null;
  currency: string;
  sourceUrl: string | null;
  imageUrl: string | null;
  /**
   * Who is putting the event on, already resolved by
   * `lib/event-organizer.ts` — the credit the tile prints under the title,
   * the same one the homepage mosaic shows.
   */
  organizer?: { name: string } | null;
  theater: {
    name: string;
    website: string | null;
  };
};

type ShowTileGridProps = {
  activeCategory?: EventCategory;
  freeLabel: string;
  locale: Locale;
  shows: TileShow[];
  /**
   * Print the day under each title. For every listing that spans more than one
   * day; a page about a single day already says which one in its heading.
   */
  showDay?: boolean;
};

function localeTag(locale: string): string {
  return LOCALE_TAGS[locale] ?? LOCALE_TAGS.es;
}

function dayLabelFromDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(localeTag(locale), {
    day: 'numeric',
    month: 'short',
    weekday: 'long',
    timeZone: DISPLAY_TZ,
  })
    .format(date)
    .replace(/\./g, '');
}

/**
 * When a tile's event is, for a listing that mixes days: "sáb, 26 dic · 19:00",
 * or "Hasta el dom, 27 dic" for a run already under way, whose opening day is
 * no longer news to anyone. Null for a listing with no date.
 */
export function dayLine(
  show: Pick<TileShow, 'startsAt' | 'endsAt'>,
  locale: Locale,
  now: Date
): { label: string; dateTime: string } | null {
  if (isRunUnderWay(show, now)) {
    return {
      label: fill(getDictionary(locale).tiles.until, {
        day: formatDayShort(show.endsAt, locale, now),
      }),
      dateTime: santiagoDateKey(show.endsAt),
    };
  }
  if (!show.startsAt) return null;
  const time = formatShowTime(show.startsAt, locale);
  return {
    label: [formatDayShort(show.startsAt, locale, now), time].filter(Boolean).join(' · '),
    // The hour only when the source printed one, as everywhere else.
    dateTime: time ? show.startsAt.toISOString() : santiagoDateKey(show.startsAt),
  };
}

function primaryCategory(show: TileShow): EventCategory {
  return show.categories.find(isEventCategory) ?? 'otros';
}

export function ShowTileGrid({
  activeCategory,
  freeLabel,
  locale,
  shows,
  showDay = false,
}: ShowTileGridProps) {
  const now = new Date();
  // A tile opens the event's page on DondeGO, which is in turn what links out
  // to the source. A listing with no link back to a source has nothing for
  // that page to offer, so it stays out of the grid; the listing queries
  // already exclude those, and this is the last line of defence.
  const linked = shows.filter(hasDirectLink);
  const placements = planTiles(linked.length);

  return (
    <div className={TILE_GRID_CLASS}>
      {linked.map((show, index) => {
        const category = activeCategory ?? primaryCategory(show);
        const priceLabel = formatPriceLabel(show.priceCents, show.currency, {
          freeLabel,
          fallbackText: show.priceText,
        });
        const timeLabel = show.startsAt ? formatShowTime(show.startsAt.toISOString(), locale) : null;
        // A listing with no date says nothing about when it is: the tooltip
        // drops the line rather than standing a placeholder in for it, the
        // same rule the visible time follows.
        const dayLabel = show.startsAt ? dayLabelFromDate(show.startsAt, locale) : null;
        // Where the event comes from, credited the same way the homepage
        // mosaic credits it: the organisation running the night, never the
        // ticketing platform the listing was scraped through.
        const organizer = show.organizer?.name ?? null;
        const day = showDay ? dayLine(show, locale, now) : null;

        return (
          <Tile
            key={show.id}
            href={listedShowHref(show)}
            className={placements[index].className}
            prominent={placements[index].prominent}
            title={show.title}
            // One short muted token after the title, where the reference puts
            // its age rating: the price when we know it, otherwise the time.
            // With the day printed, the time is already there beside it.
            meta={priceLabel || (day ? null : timeLabel)}
            day={day}
            organizer={organizer}
            tooltip={[dayLabel, timeLabel, ...creditParts(show)].filter(Boolean).join(' · ')}
            imageUrl={show.imageUrl}
            blackPoster={isNativeListedShow(show)}
            seed={show.id}
            glyph={CATEGORY_GLYPHS[category]}
          />
        );
      })}
    </div>
  );
}
