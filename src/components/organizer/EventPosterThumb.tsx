import clsx from 'clsx';
import { TitlePoster } from '@/components/ui';

interface EventPosterThumbProps {
  /** Kept for callers that pass it; the fallback poster shows the title now. */
  eventId: string;
  title?: string;
  coverImage?: string | null;
  className?: string;
}

/**
 * The event's poster at list size, for the organizer dashboard rows. Without
 * artwork it shows the same black title poster the public pages use, so the
 * organizer sees exactly what visitors will see.
 */
export function EventPosterThumb({ eventId, title, coverImage, className }: EventPosterThumbProps) {
  return (
    <span
      className={clsx(
        'relative block aspect-[4/3] w-20 shrink-0 overflow-hidden rounded bg-neutral-900 sm:w-24',
        className
      )}
    >
      <TitlePoster title={title} />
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
