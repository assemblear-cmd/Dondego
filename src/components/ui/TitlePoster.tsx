import clsx from 'clsx';

export interface TitlePosterProps {
  /** Event title, set across the poster. Omit where the layout already shows it. */
  title?: string;
  className?: string;
}

/**
 * The poster an event gets when the organizer publishes without artwork: plain
 * black with the title set on it. Deliberately not the seeded duotone cover —
 * a black card reads as "this is the event, no image yet" rather than as a
 * decorative image nobody chose.
 */
export function TitlePoster({ title, className }: TitlePosterProps) {
  return (
    <div
      aria-hidden
      // Sized against the poster's own width, so the same component works as a
      // list thumbnail and as a full-width cover.
      style={{ containerType: 'inline-size' }}
      className={clsx('absolute inset-0 flex items-center justify-center bg-black p-[6%]', className)}
    >
      {title && (
        <span
          className="line-clamp-4 text-center font-serif font-bold uppercase leading-tight tracking-tight text-white"
          style={{ fontSize: 'clamp(0.7rem, 9cqw, 3rem)' }}
        >
          {title}
        </span>
      )}
    </div>
  );
}
