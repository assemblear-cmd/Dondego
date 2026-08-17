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
   * Who is putting the event on, printed under the title. Never the ticketing
   * platform the listing came through — see lib/event-organizer.ts.
   */
  organizer?: string | null;
  /** Larger title — for the hero footprint of the mosaic. */
  prominent?: boolean;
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
  organizer,
  prominent = false,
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
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
      ) : blackPoster ? (
        <TitlePoster />
      ) : (
        <CoverPlaceholder seed={seed} glyph={glyph} />
      )}

      {/* Bottom scrim only — the reference keeps the upper two thirds of the
          photo untouched and leans on the title's text-shadow for contrast. */}
      <div className="absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />

      {/* …plus a hard fade over the bottom fifth: fully transparent where the
          band starts, solid black at the very edge, so the last title line and
          the organizer credit always sit on maximum contrast. */}
      <div className="absolute inset-x-0 bottom-0 h-1/5 bg-gradient-to-t from-black to-transparent" />

      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4 lg:p-5">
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
