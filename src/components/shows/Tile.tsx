import clsx from 'clsx';
import type { ReactNode } from 'react';
import { CoverPlaceholder } from '@/components/ui/CoverPlaceholder';
import { TitlePoster } from '@/components/ui/TitlePoster';

export type TileProps = {
  href: string;
  title: string;
  /**
   * Short muted token rendered inline after the title — the slot the reference
   * uses for its age rating ("16+", "0+"). We put the price (or the time when
   * there is no price) there.
   */
  meta?: string | null;
  imageUrl?: string | null;
  /** Stable seed for the gradient fallback when there is no cover image. */
  seed: string;
  /** Watermark glyph for the fallback cover. */
  glyph?: string;
  /**
   * Use the plain black poster instead of the seeded duotone one. Set for
   * events published without artwork — the tile already draws the title over
   * it, which is the whole poster.
   */
  blackPoster?: boolean;
  /** Optional label above the title (used for paid placements). */
  eyebrow?: ReactNode;
  /**
   * When it is, printed under the title. Under and not over it because the
   * text is held to the tile's bottom edge: a title too long for a small tile
   * runs out through the top, and the day must not be what goes with it.
   */
  day?: { label: string; dateTime: string } | null;
  /**
   * Who is putting the event on, printed under the title. Never the ticketing
   * platform the listing came through — see lib/event-organizer.ts.
   */
  organizer?: string | null;
  /** Larger title — for the hero footprint of the mosaic. */
  prominent?: boolean;
  /**
   * Load this poster ahead of the others. Set on the tile that opens the
   * mosaic: it is the largest thing on the homepage and so almost always the
   * Largest Contentful Paint, and the lazy default every other tile wants told
   * the browser to deprioritise the one image the score is measured on.
   */
  priority?: boolean;
  /** Full details (date, venue) as a tooltip, since the tile itself is bare. */
  tooltip?: string;
  external?: boolean;
  className?: string;
};

/**
 * A poster tile in the afisha style: the image is the card. No frame, no
 * rounded corners, no badges — just the cover under a bottom scrim with a
 * serif title over it, and the title underlining on hover.
 */
export function Tile({
  href,
  title,
  meta,
  imageUrl,
  seed,
  glyph,
  blackPoster = false,
  eyebrow,
  day,
  organizer,
  prominent = false,
  priority = false,
  tooltip,
  external = false,
  className,
}: TileProps) {
  return (
    <a
      href={href}
      title={tooltip}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={clsx(
        'group relative block overflow-hidden bg-neutral-900 no-underline',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral',
        className
      )}
    >
      {imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl}
          alt=""
          loading={priority ? 'eager' : 'lazy'}
          fetchPriority={priority ? 'high' : undefined}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      ) : blackPoster ? (
        <TitlePoster />
      ) : (
        <CoverPlaceholder seed={seed} glyph={glyph} />
      )}

      {/* The scrim is the text block's own background, not a fixed slice of the
          tile: a band sized to the tile (a fifth, a third) leaves the caption
          sitting above its own fade — the text runs 88–144px tall while a fifth
          of a small tile is 39px. Sized to the text it always lands where the
          words are: transparent at the top of the run-up, solid black at the
          bottom edge. The generous top padding is that run-up. */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/80 to-transparent p-3 pt-8 sm:p-4 sm:pt-12 lg:p-5 lg:pt-16">
        {eyebrow}
        <h3
          className={clsx(
            'tile-title font-serif font-bold leading-[1.15] text-white',
            prominent ? 'text-lg sm:text-2xl lg:text-[1.75rem]' : 'text-[0.95rem] sm:text-lg lg:text-xl'
          )}
        >
          <span className="decoration-[1.5px] underline-offset-[6px] group-hover:underline">
            {title}
          </span>
          {meta && <span className="ml-2 font-normal text-white/55">{meta}</span>}
        </h3>
        {day && (
          <p className="tile-title mt-1 text-[11px] font-bold uppercase tracking-[0.06em] text-white sm:text-xs">
            <time dateTime={day.dateTime}>{day.label}</time>
          </p>
        )}
        {organizer && (
          // The credit sits under the title in the tile's own scrim: small and
          // quiet, so it reads as an attribution rather than as a second title.
          <p className="tile-title mt-1 truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-white/70 sm:text-xs">
            {organizer}
          </p>
        )}
      </div>
    </a>
  );
}
