import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * The app's console top bar: back arrow, one bold title, actions on the right.
 *
 * Every organizer screen in the Android app opens with this row
 * (`OrganizerTopBar`), so the phone web console draws the same one instead of
 * a page-specific heading block. The title truncates rather than wraps — an
 * event name is arbitrary length and the bar has to stay one line high.
 */
export function ConsoleTopBar({
  title,
  backHref,
  backLabel,
  actions,
}: {
  title: string;
  backHref?: string;
  backLabel?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1">
      {backHref && (
        <Link
          href={backHref}
          aria-label={backLabel}
          className="-ml-2 flex size-10 shrink-0 items-center justify-center rounded-full text-ink no-underline transition hover:bg-black/5 dark:hover:bg-white/10"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M19 12H5" />
            <path d="m12 19-7-7 7-7" />
          </svg>
        </Link>
      )}
      <h1 className="min-w-0 flex-1 truncate text-2xl font-extrabold text-ink">{title}</h1>
      {actions}
    </div>
  );
}
