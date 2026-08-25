import type { Locale } from '@/i18n/config';
import { isEventCategory } from '@/lib/data/shows';
import { hasDirectLink } from '@/lib/data/showQuery';
import { isNativeListedShow } from '@/lib/mobile/events';
import { listedShowHref } from '@/lib/event-href';
import { formatShowTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import type { EventCategory } from '@/lib/taxonomy';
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
};

type TileShow = {
  id: string;
  title: string;
  startsAt: Date | null;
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
  tbaLabel: string;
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

function primaryCategory(show: TileShow): EventCategory {
  return show.categories.find(isEventCategory) ?? 'otros';
}

function dedupe(parts: (string | null | undefined)[]): string[] {
  return parts.filter((part): part is string => !!part).filter((part, i, all) => all.indexOf(part) === i);
}

export function ShowTileGrid({ activeCategory, freeLabel, locale, shows, tbaLabel }: ShowTileGridProps) {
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
        const dayLabel = show.startsAt ? dayLabelFromDate(show.startsAt, locale) : tbaLabel;
        // Where the event comes from, credited the same way the homepage
        // mosaic credits it: the organisation running the night, never the
        // ticketing platform the listing was scraped through.
        const organizer = show.organizer?.name ?? null;

        return (
          <Tile
            key={show.id}
            href={listedShowHref(show)}
            className={placements[index].className}
            prominent={placements[index].prominent}
            title={show.title}
            // One short muted token after the title, where the reference puts
            // its age rating: the price when we know it, otherwise the time.
            meta={priceLabel || timeLabel}
            organizer={organizer}
            // The venue repeats the credit whenever the listing came through a
            // platform (the credit is that venue), so the tooltip keeps one.
            tooltip={dedupe([dayLabel, timeLabel, organizer, show.venue]).join(' · ')}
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
