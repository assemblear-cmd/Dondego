import type { Locale } from '@/i18n/config';
import { isEventCategory } from '@/lib/data/shows';
import { hasDirectLink } from '@/lib/data/showQuery';
import { isNativeListedShow } from '@/lib/mobile/events';
import { formatTime } from '@/lib/format';
import { listedShowLikeKey } from '@/lib/likes';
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
  /** Like keys the visitor has already saved; empty for anonymous readers. */
  likedKeys?: Set<string>;
  signedIn?: boolean;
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

export function ShowTileGrid({
  activeCategory,
  freeLabel,
  locale,
  shows,
  tbaLabel,
  likedKeys,
  signedIn = false,
}: ShowTileGridProps) {
  // A tile has to open the event itself. Anything without its own link is left
  // out rather than dropped on a venue homepage; the listing queries already
  // exclude those, so this is the last line of defence.
  const linked = shows.filter(hasDirectLink);
  const placements = planTiles(linked.length);

  return (
    <div className={TILE_GRID_CLASS}>
      {linked.map((show, index) => {
        const category = activeCategory ?? primaryCategory(show);
        const href = show.sourceUrl!;
        const priceLabel = formatPriceLabel(show.priceCents, show.currency, {
          freeLabel,
          fallbackText: show.priceText,
        });
        const timeLabel = show.startsAt ? formatTime(show.startsAt.toISOString(), locale) : null;
        const dayLabel = show.startsAt ? dayLabelFromDate(show.startsAt, locale) : tbaLabel;
        const likeKey = listedShowLikeKey(show);

        return (
          <Tile
            key={show.id}
            like={{ targetKey: likeKey, liked: likedKeys?.has(likeKey) ?? false, signedIn, locale }}
            href={href}
            external={href.startsWith('http')}
            className={placements[index].className}
            prominent={placements[index].prominent}
            title={show.title}
            // One short muted token after the title, where the reference puts
            // its age rating: the price when we know it, otherwise the time.
            meta={priceLabel || timeLabel}
            tooltip={[dayLabel, timeLabel, show.theater.name, show.venue].filter(Boolean).join(' · ')}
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
