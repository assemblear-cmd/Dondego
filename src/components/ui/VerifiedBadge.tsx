import clsx from 'clsx';

// The blue check that sits to the right of an organization's avatar.
//
// Three states, one shape: a filled blue seal once an admin has approved the
// page, and the same check drawn as a hollow outline while it is unverified or
// under review. The outline is what the organizer presses in their own console
// to open the application — hence "press the outline of the check".

export type VerifiedBadgeState = 'verified' | 'pending' | 'none';

export interface VerifiedBadgeProps {
  state: VerifiedBadgeState;
  /** Accessible name, and the native tooltip on hover. Always localized. */
  title: string;
  size?: number;
  className?: string;
}

const CHECK_PATH = 'M16.6 8.8 10.4 15 7.4 12';

export function VerifiedBadge({ state, title, size = 20, className }: VerifiedBadgeProps) {
  const verified = state === 'verified';

  return (
    <svg
      role="img"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={clsx('shrink-0', verified ? 'text-[#1d9bf0]' : 'text-muted', className)}
    >
      <title>{title}</title>
      {verified ? (
        <>
          <circle cx="12" cy="12" r="10" fill="currentColor" />
          <path
            d={CHECK_PATH}
            fill="none"
            stroke="#fff"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <circle
            cx="12"
            cy="12"
            r="10"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            // Under review reads as "in progress" without needing a second colour.
            strokeDasharray={state === 'pending' ? '3 3' : undefined}
          />
          <path
            d={CHECK_PATH}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}
