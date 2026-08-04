import { Container } from '@/components/ui';
import { Tile } from '@/components/shows/Tile';
import { TILE_GRID_CLASS, planTiles } from '@/components/shows/tileLayout';
import { getLocale } from '@/i18n/getLocale';
import { eventCategoryLabel, getHomeNav } from '@/i18n/homeNav';
import type { ListedShow } from '@/lib/data/shows';
import { listedShowLikeKey, nativeLikeKey } from '@/lib/likes';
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

// One slot per featured category, plus one backfilled event: eight tiles is
// the shortest mosaic the 9-column grid can close while still opening with the
// hero. Paid placements only cover positions 1..7 (see HomepageTile).
const MOSAIC_SLOTS = FEATURED_EVENT_CATEGORIES.length + 1;

function buildCategoryMosaic(
  items: ListedShow[],
  preferredCategories: string[] = []
): MosaicTile[] {
  const slots = MOSAIC_SLOTS;

  const counts = new Map<EventCategory, number>();
  for (const item of items) {
    for (const category of FEATURED_EVENT_CATEGORIES) {
      if (item.categories.includes(category)) {
        counts.set(category, (counts.get(category) ?? 0) + 1);
      }
    }
  }

  // Only categories that actually have events. The visitor's onboarding picks
  // lead, then busiest first (stable sort keeps the canonical order for ties).
  const preferred = new Set(preferredCategories);
  const ordered = [...FEATURED_EVENT_CATEGORIES]
    .filter((category) => (counts.get(category) ?? 0) > 0)
    .sort((a, b) => {
      const aPreferred = preferred.has(a) ? 1 : 0;
      const bPreferred = preferred.has(b) ? 1 : 0;
      if (aPreferred !== bPreferred) return bPreferred - aPreferred;
      return (counts.get(b) ?? 0) - (counts.get(a) ?? 0);
    });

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

/**
 * Ids of the events the mosaic will put on screen for these items. The rest of
 * the homepage uses it to avoid showing the same event twice: a reader who
 * sees one poster in the mosaic and the same poster again beside the weekend
 * card learns nothing the second time.
 */
export function mosaicShowIds(items: ListedShow[], preferredCategories?: string[]): string[] {
  return buildCategoryMosaic(items, preferredCategories ?? [])
    .filter((tile): tile is Extract<MosaicTile, { kind: 'show' }> => tile.kind === 'show')
    .map((tile) => tile.show.id);
}

// Diversified event mosaic under the date block: one slot per event category
// that has upcoming events (busiest categories first), backfilled with more
// events so the grid keeps its full horizontal rhythm.
export function Mosaic({
  items,
  promoted = [],
  preferredCategories,
  likedKeys,
  signedIn = false,
}: {
  items: ListedShow[];
  // Paid tile placements keyed by mosaic position (1..7); slots without an
  // active placement fall back to the normal category/show tile.
  promoted?: PromotedTile[];
  // Signed-in visitor's onboarding picks: these categories lead the grid.
  preferredCategories?: string[];
  // Like keys the visitor has already saved; empty for anonymous readers.
  likedKeys?: Set<string>;
  signedIn?: boolean;
}) {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const tiles = buildCategoryMosaic(items, preferredCategories ?? []);
  const promotedByPosition = new Map(promoted.map((tile) => [tile.position, tile]));
  const placements = planTiles(tiles.length);
  if (tiles.length === 0) return null;

  return (
    // No section heading: the reference layout runs the mosaic straight under
    // the date strip.
    <section className="pb-3 pt-4" aria-label={nav.featuredTitle}>
      <Container size="wide">
        <div className={TILE_GRID_CLASS}>
          {tiles.map((tile, i) => {
            const { className: span, prominent } = placements[i];
            const promo = promotedByPosition.get(i + 1);

            if (promo) {
              const promoKey = nativeLikeKey(promo.eventId);
              return (
                <Tile
                  key={`promo-${promo.position}`}
                  href={`/events/${promo.eventId}`}
                  like={{
                    targetKey: promoKey,
                    liked: likedKeys?.has(promoKey) ?? false,
                    signedIn,
                    locale,
                  }}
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
            // A tile standing for a category is not an event, so it has
            // nothing to save.
            const likeKey = show ? listedShowLikeKey(show) : null;

            return (
              <Tile
                key={tile.kind === 'show' ? tile.show.id : cat}
                href={show?.sourceUrl ?? '/teatros'}
                like={
                  likeKey
                    ? { targetKey: likeKey, liked: likedKeys?.has(likeKey) ?? false, signedIn, locale }
                    : undefined
                }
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
