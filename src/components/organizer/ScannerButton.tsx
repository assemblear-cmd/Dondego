'use client';

import { useState } from 'react';
import clsx from 'clsx';
import { buttonClasses, LinkButton } from '@/components/ui';
import type { Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

/**
 * The event console's link into the ticket scanner, locked while the event is
 * still in moderation — nothing can be checked in at a door that has not been
 * verified yet.
 *
 * The locked state is deliberately `aria-disabled` rather than `disabled`: a
 * disabled button swallows pointer events, and on a phone — where there is no
 * hover to fall back on — that would leave the reason for the lock with no way
 * to reach it. This way a tap reveals it, a hover shows it, and the button
 * still announces itself as unavailable and never navigates.
 */
export function ScannerButton({
  eventId,
  locale,
  locked,
  className,
}: {
  eventId: string;
  locale: Locale;
  locked: boolean;
  className?: string;
}) {
  const t = getOrganizerCopy(locale).event;
  const [hintShown, setHintShown] = useState(false);

  if (!locked) {
    return (
      <LinkButton
        href={`/organizer/scanner?eventId=${encodeURIComponent(eventId)}`}
        variant="secondary"
        size="sm"
        className={className}
      >
        {t.scanner}
      </LinkButton>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-disabled
        title={t.scannerLocked}
        onClick={() => setHintShown(true)}
        onMouseEnter={() => setHintShown(true)}
        onFocus={() => setHintShown(true)}
        // Mirrors the `disabled:` styling in buttonClasses, which cannot apply
        // here because the button is not actually disabled.
        className={buttonClasses('secondary', 'sm', clsx('cursor-not-allowed opacity-50', className))}
      >
        {t.scanner}
      </button>
      {hintShown && (
        <p role="status" className="mt-1 text-xs text-muted">
          {t.scannerLocked}
        </p>
      )}
    </>
  );
}
