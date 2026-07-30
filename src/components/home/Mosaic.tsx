import Link from 'next/link';
import { Container } from '@/components/ui';
import { Tile } from '@/components/shows/Tile';
import { TILE_GRID_CLASS, isHeroTile, tileSpan } from '@/components/shows/tileLayout';
import { getLocale } from '@/i18n/getLocale';
import { eventCategoryLabel, getHomeNav } from '@/i18n/homeNav';
import type { ListedShow } from '@/lib/data/shows';
import type { PromotedTile } from '@/lib/promotion/homepage';
import { FEATURED_EVENT_CATEGORIES, type EventCategory } from '@/lib/taxonomy';

const EVENT_CATEGORY_EMOJI: Record<string, string> = {
  concierto: '🎵',
  festival: '🎉',
  exposicion: '🖼️',
  charla: '🎤',
  'obra-de-teatro': '🎭',
  'evento-interactivo': '🕹️',
  otros: '🎟️',
};

type MosaicTile =
  | { kind: 'show'; category: EventCategory; show: ListedShow }
  | { kind: 'category'; category: EventCategory };

function buildCategoryMosaic(items: ListedShow[]): MosaicTile[] {
  const slots = FEATURED_EVENT_CATEGORIES.length;

  const counts = new Map<EventCategory, number>();
  for (const item of items) {
    for (const category of FEATURED_EVENT_CATEGORIES) {
      if (item.categories.includes(category)) {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
  }

  // Only categories that actually have events, busiest first (stable sort
  // keeps the canonical order for ties).
  const ordered = [...FEATURED_EVENT_CATEGORIES]
    .filter((category) => (counts.get(category) ?? 0) > 0)
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));

  const used = new Set<string>();
  const tiles: MosaicTile[] = [];
  for (const category of ordered) {
    if (tiles.length >= slots) break;
    const show = items.find((item) => !used.has(item.id) && item.categories.includes(category));
    if (!show) continue;
    used.add(show.id);
    tiles.push({ kind: 'show', category, show });
  }

  // Backfill leftover slots with more real events instead of empty category
  // tiles, so the grid never advertises a category without content.
  for (const item of items) {
    if (tiles.length >= slots) break;
    if (used.has(item.id)) continue;
    used.add(item.id);
    const category =
      FEATURED_EVENT_CATEGORIES.find((c) => item.categories.includes(c)) ?? 'otros';
    tiles.push({ kind: 'show', category, show: item });
  }

  return tiles;
}

// Diversified event mosaic under the date block: one slot per event category
// that has upcoming events (busiest categories first), backfilled with more
// events so the grid keeps its full horizontal rhythm.
export function Mosaic({
  items,
  promoted = [],
}: {
  items: ListedShow[];
  // Paid tile placements keyed by mosaic position (1..7); slots without an
  // active placement fall back to the normal category/show tile.
  promoted?: PromotedTile[];
}) {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const tiles = buildCategoryMosaic(items);
  const promotedByPosition = new Map(promoted.map((tile) => [tile.position, tile]));
  if (tiles.length === 0) return null;

  return (
    <section className="pb-3 pt-6" aria-labelledby="home-featured-title">
      <Container size="wide">
        <div className="mb-4 flex items-center justify-between gap-4 max-[360px]:flex-col max-[360px]:items-start max-[360px]:gap-2">
          <h2 id="home-featured-title" className="font-serif text-xl font-bold text-ink sm:text-2xl">
            {nav.featuredTitle}
          </h2>
          <Link
            href="/teatros"
            className="shrink-0 text-sm font-semibold text-coral no-underline hover:underline"
          >
            {nav.featuredCta} →
          </Link>
        </div>

        <div className={TILE_GRID_CLASS}>
          {tiles.map((tile, i) => {
            const span = tileSpan(i);
            const prominent = isHeroTile(i);
            const promo = promotedByPosition.get(i + 1);

            if (promo) {
              return (
                <Tile
                  key={`promo-${promo.position}`}
                  href={`/events/${promo.eventId}`}
                  className={span}
                  prominent={prominent}
                  title={promo.title}
                  tooltip={promo.venue}
                  imageUrl={promo.coverImage}
                  seed={promo.eventId}
                  eyebrow={
                    <span className="mb-1.5 inline-block bg-coral px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      Promoted
                    </span>
                  }
                />
              );
            }

            const cat = tile.category;
            const show = tile.kind === 'show' ? tile.show : null;

            return (
              <Tile
                key={tile.kind === 'show' ? tile.show.id : cat}
                href={show?.sourceUrl ?? '/teatros'}
                external={!!show?.sourceUrl}
                className={span}
                prominent={prominent}
                title={show?.title ?? eventCategoryLabel(locale, cat)}
                tooltip={[eventCategoryLabel(locale, cat), show?.theater?.name].filter(Boolean).join(' · ')}
                imageUrl={show?.imageUrl}
                seed={show?.id ?? cat}
                glyph={EVENT_CATEGORY_EMOJI[cat]}
              />
            );
          })}
        </div>
      </Container>
    </section>
  );
}
