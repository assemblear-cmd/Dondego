import { Container } from '@/components/ui';
import { Tile } from '@/components/shows/Tile';
import { TILE_GRID_CLASS, planTiles } from '@/components/shows/tileLayout';
import { getLocale } from '@/i18n/getLocale';
import { eventCategoryLabel, getHomeNav } from '@/i18n/homeNav';
import { isEventCategory, type ListedShow } from '@/lib/data/shows';
import type { PromotedTile } from '@/lib/promotion/homepage';
import type { EventCategory } from '@/lib/taxonomy';

const EVENT_CATEGORY_EMOJI: Record<EventCategory, string> = {
  concierto: '🎵',
  festival: '🎉',
  exposicion: '🖼️',
  charla: '🎤',
  'obra-de-teatro': '🎭',
  'evento-interactivo': '🕹️',
  comedia: '😄',
  'fiesta-y-vida-nocturna': '🌃',
  networking: '🤝',
  negocios: '💼',
  tecnologia: '💻',
  gastronomia: '🍽️',
  'curso-taller': '🛠️',
  'salud-y-bienestar': '🧘',
  deportes: '⚽',
  familia: '👨‍👩‍👧',
  cine: '🎬',
  beneficencia: '💗',
  'religion-espiritualidad': '🕯️',
  otros: '🎟️',
};

// Eight tiles is the shortest mosaic the 9-column grid can close while still
// opening with the hero. Paid placements only cover positions 1..7 (see
// HomepageTile). Exported because the admin promotions board draws the same
// grid, and because the page has to ask for exactly this many events.
export const MOSAIC_SLOTS = 8;

// Diversified event mosaic under the date block. Which events it shows is
// decided on the page by `selectMosaicEvents` — one category per event, and
// never the same event twice — so this component only lays them out.
export function Mosaic({
  items,
  promoted = [],
}: {
  items: ListedShow[];
  // Paid tile placements keyed by mosaic position (1..7); slots without an
  // active placement fall back to the normal show tile.
  promoted?: PromotedTile[];
}) {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const promotedByPosition = new Map(promoted.map((tile) => [tile.position, tile]));
  const placements = planTiles(items.length);
  if (items.length === 0) return null;

  return (
    // No section heading: the reference layout runs the mosaic straight under
    // the date strip.
    <section className="pb-3 pt-4" aria-label={nav.featuredTitle}>
      <Container size="wide">
        <div className={TILE_GRID_CLASS}>
          {items.map((show, i) => {
            const { className: span, prominent } = placements[i];
            const promo = promotedByPosition.get(i + 1);

            if (promo) {
              return (
                <Tile
                  key={`promo-${promo.position}`}
                  href={`/events/${promo.eventId}`}
                  className={span}
                  prominent={prominent}
                  title={promo.title}
                  organizer={promo.organizer}
                  tooltip={[promo.organizer, promo.venue].filter(Boolean).join(' · ')}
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

            // The tile is labelled with the event's own leading category — the
            // one that earned it its place in the mosaic.
            const cat = show.categories.find(isEventCategory) ?? 'otros';

            return (
              <Tile
                key={show.id}
                href={show.sourceUrl ?? '/teatros'}
                external={!!show.sourceUrl}
                className={span}
                prominent={prominent}
                title={show.title}
                // Who runs the event, not the ticketing platform we scraped it
                // through: a reader recognises Movistar Arena, not Songkick.
                organizer={show.organizer?.name}
                tooltip={[eventCategoryLabel(locale, cat), show.organizer?.name].filter(Boolean).join(' · ')}
                imageUrl={show.imageUrl}
                seed={show.id}
                glyph={EVENT_CATEGORY_EMOJI[cat]}
              />
            );
          })}
        </div>
      </Container>
    </section>
  );
}
