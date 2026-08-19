import clsx from 'clsx';
import { TitlePoster } from '@/components/ui';

interface EventPosterThumbProps {
  /** Kept for callers that pass it; the fallback poster shows the title now. */
  eventId: string;
  title?: string;
  coverImage?: string | null;
  className?: string;
  /** `square` is the app's console thumb; `poster` the wider listing crop. */
  shape?: 'poster' | 'square';
}

/**
 * The event's poster at list size, for the organizer dashboard rows. Without
 * artwork it shows the same black title poster the public pages use, so the
 * organizer sees exactly what visitors will see.
 */
export function EventPosterThumb({
  eventId,
  title,
  coverImage,
  className,
  shape = 'poster',
}: EventPosterThumbProps) {
  return (
    <span
      className={clsx(
        'relative block shrink-0 overflow-hidden rounded bg-neutral-900',
        shape === 'square' ? 'aspect-square w-14' : 'aspect-[4/3] w-20 sm:w-24',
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
