import Link from 'next/link';
import { CoverPlaceholder } from '@/components/ui/CoverPlaceholder';
import { TitlePoster } from '@/components/ui/TitlePoster';

export type CalendarPosterDetails = {
  /**
   * The hour it starts, or null when nothing on the site may stand in for it.
   *
   * A listing prints an exact hour or prints nothing at all: a placeholder
   * ("Time TBA", "Ongoing") sits in the slot a reader scans for the showtime
   * and answers a question it was never told the answer to.
   */
  time: string | null;
  /** Where it happens — the organiser and the room, already joined. */
  place: string | null;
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
};

/**
 * One event in the calendar: a poster with the title on it and the hour, the
 * credit and the price under it.
 *
 * The whole tile is the link. It used to be a `<details>` whose summary opened
 * the facts in place and hid the event page behind a second tap; a poster on a
 * phone reads as something you open, so the tap now goes where it looks like it
 * goes. What the fold used to hide is printed instead — except the category,
 * which the rail on the left of the day says once for the whole group.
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
}: CalendarPosterTileProps) {
  // An event published without artwork gets the black card with its title set
  // across it — that card already *is* the title, so the scrim underneath it
  // would print the same words twice.
  const titleCard = !imageUrl && blackPoster;
  const credit = [details.place, details.price].filter(Boolean).join(' · ');

  return (
    <Link
      href={href}
      title={ariaLabel}
      aria-label={ariaLabel}
      className="group block rounded-sm no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2 focus-visible:ring-offset-surface dark:focus-visible:ring-offset-canvas"
    >
      {/* Landscape is what the sources publish — most listings arrive with a
          16:9 banner — so the poster is wide rather than portrait: a
          portrait crop of one of those cuts the artwork's own lettering off
          at both edges. */}
      <span className="relative block aspect-[4/3] overflow-hidden bg-neutral-900">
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

        {/* Sized to the title rather than to the poster, so the fade always
            lands where the words are — the same scrim the mosaic tiles use. */}
        {!titleCard && (
          <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black via-black/80 to-transparent p-3 pt-10 sm:p-4 sm:pt-12">
            {/* No `block` beside the clamp: the two set `display` against each
                other and the clamp loses, which let a long title run the whole
                height of the poster. */}
            <span className="line-clamp-3 font-serif text-base font-bold leading-tight text-white sm:text-lg">
              {title}
            </span>
          </span>
        )}
      </span>

      <span className="block px-1 pt-2">
        {/* No line at all when the hour is unknown — see CalendarPosterDetails. */}
        {details.time && (
          <span className="block text-sm font-semibold text-coral">{details.time}</span>
        )}
        {credit && (
          // Two lines at most: a venue with its full postal name would
          // otherwise set the height of every tile in the row beside it.
          <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted">{credit}</span>
        )}
      </span>
    </Link>
  );
}
