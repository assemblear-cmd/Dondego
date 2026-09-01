import Link from 'next/link';
import { CoverPlaceholder } from '@/components/ui/CoverPlaceholder';
import { TitlePoster } from '@/components/ui/TitlePoster';

export type CalendarPosterDetails = {
  /** The hour it starts, or the stand-in for a run that opened earlier. */
  time: string;
  /** Where it happens — the organiser and the room, already joined. */
  place: string | null;
  category: string;
  price: string | null;
};

export type CalendarPosterTileProps = {
  href: string;
  title: string;
  imageUrl: string | null;
  /** Stable seed for the gradient fallback when there is no artwork. */
  seed: string;
  /** Watermark glyph for that fallback. */
  glyph?: string;
  /** Plain black poster instead of the seeded duotone one — see Tile. */
  blackPoster?: boolean;
  details: CalendarPosterDetails;
  /** Full day + title, for the tile's tooltip and its assistive name. */
  ariaLabel: string;
  ticketsLabel: string;
};

/**
 * One event in the calendar: a poster with nothing on it but the title.
 *
 * The calendar used to print the hour, the credit, the price and a ticket link
 * on every row, which read as a spreadsheet on a phone. Here the poster is the
 * whole tile and everything else is folded away — a tap opens the facts under
 * it (when, where, what kind, how much) and the link out. `<details>` does the
 * folding, so the page stays a Server Component with no JavaScript of its own.
 */
export function CalendarPosterTile({
  href,
  title,
  imageUrl,
  seed,
  glyph,
  blackPoster = false,
  details,
  ariaLabel,
  ticketsLabel,
}: CalendarPosterTileProps) {
  // An event published without artwork gets the black card with its title set
  // across it — that card already *is* the title, so the scrim underneath it
  // would print the same words twice.
  const titleCard = !imageUrl && blackPoster;

  return (
    <details className="group">
      <summary
        title={ariaLabel}
        className="list-none rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:ring-offset-surface dark:focus-visible:ring-offset-canvas [&::-webkit-details-marker]:hidden"
      >
        {/* Landscape is what the sources publish — most listings arrive with a
            16:9 banner — so the poster is wide rather than portrait: a
            portrait crop of one of those cuts the artwork's own lettering off
            at both edges. */}
        <span className="relative block aspect-[4/3] cursor-pointer overflow-hidden bg-neutral-900">
          {imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : titleCard ? (
            <TitlePoster title={title} />
          ) : (
            <CoverPlaceholder seed={seed} glyph={glyph} />
          )}

          {/* The only affordance on the poster: a plus that becomes a minus
              once the facts are showing. */}
          <span
            aria-hidden
            className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-base font-light leading-none text-white/90 transition-transform duration-200 group-open:rotate-45"
          >
            +
          </span>

          {/* Sized to the title rather than to the poster, so the fade always
              lands where the words are — the same scrim the mosaic tiles use. */}
          {!titleCard && (
            <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black via-black/80 to-transparent p-3 pt-10 sm:p-4 sm:pt-12">
              <span className="line-clamp-3 block font-serif text-base font-bold leading-tight text-white sm:text-lg">
                {title}
              </span>
            </span>
          )}
        </span>
      </summary>

      <div className="px-1 pt-3">
        <p className="text-sm font-semibold text-coral">{details.time}</p>
        {details.place && <p className="mt-1 text-sm text-muted">{details.place}</p>}
        <p className="mt-1 text-[0.6875rem] font-semibold uppercase tracking-[0.1em] text-muted">
          {details.category}
          {details.price ? ` · ${details.price}` : ''}
        </p>
        <Link
          href={href}
          className="mt-2 inline-block text-sm font-semibold text-coral no-underline hover:underline"
        >
          {ticketsLabel} →
        </Link>
      </div>
    </details>
  );
}
