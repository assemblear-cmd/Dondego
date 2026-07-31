import clsx from 'clsx';
import { CoverPlaceholder } from '@/components/ui';

interface EventPosterThumbProps {
  /** Stable seed for the gradient shown when there is no poster yet. */
  eventId: string;
  coverImage?: string | null;
  className?: string;
}

/**
 * The event's poster at list size, for the organizer dashboard rows. Falls back
 * to the seeded gradient cover so a draft without artwork still reads as a row
 * with an image rather than a hole.
 */
export function EventPosterThumb({ eventId, coverImage, className }: EventPosterThumbProps) {
  return (
    <span
      className={clsx(
        'relative block aspect-[4/3] w-20 shrink-0 overflow-hidden rounded bg-neutral-900 sm:w-24',
        className
      )}
    >
      <CoverPlaceholder seed={eventId} glyph="🎟️" />
      {coverImage && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={coverImage}
          alt=""
          loading="lazy"
          className="absolute inset-0 z-10 h-full w-full object-cover"
        />
      )}
    </span>
  );
}
