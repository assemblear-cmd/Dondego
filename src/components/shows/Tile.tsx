import clsx from 'clsx';
import type { ReactNode } from 'react';
import { CoverPlaceholder } from '@/components/ui/CoverPlaceholder';
import { TitlePoster } from '@/components/ui/TitlePoster';
import { LikeButton, type LikeTarget } from '@/components/likes/LikeButton';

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
  /** Larger title — for the hero footprint of the mosaic. */
  prominent?: boolean;
  /** Full details (date, venue) as a tooltip, since the tile itself is bare. */
  tooltip?: string;
  /** Save-this-event heart. Omitted for tiles that stand for a category. */
  like?: LikeTarget;
  external?: boolean;
  className?: string;
};

/**
 * A poster tile in the afisha style: the image is the card. No frame, no
 * rounded corners, no badges — just the cover under a bottom scrim with a
 * serif title over it, and the title underlining on hover.
 *
 * The heart sits at the end of that same bottom row, opposite the title. The
 * scrim is the tile's only chrome, so the heart borrows its contrast instead
 * of needing a chip of its own, and the upper two thirds of the artwork stay
 * untouched — which is the whole point of this layout. It is always visible
 * rather than revealed on hover: half these readers are on a phone, where
 * there is no hover to reveal it with.
 *
 * The link is a stretched overlay rather than a wrapper, so the heart is a
 * real button beside it instead of a button nested inside an anchor.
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
  prominent = false,
  tooltip,
  like,
  external = false,
  className,
}: TileProps) {
  return (
    <div
      className={clsx('group relative block overflow-hidden bg-neutral-900', className)}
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

      <a
        href={href}
        title={tooltip}
        aria-label={title}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
        className="absolute inset-0 z-10 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-coral"
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end gap-2 p-3 sm:p-4 lg:p-5">
        <div className="min-w-0 flex-1">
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
        </div>

        {like && (
          <LikeButton
            {...like}
            tone="overlay"
            className="pointer-events-auto -mb-1.5 -mr-2"
            iconSize={prominent ? 24 : 20}
          />
        )}
      </div>
    </div>
  );
}
