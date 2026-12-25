'use client';

import { useEffect, type AnchorHTMLAttributes } from 'react';
import type { InterestLabels } from '@/lib/analytics/interest';

// The two moments an event page reports to Analytics — see
// src/lib/analytics/interest.ts for what the labels are and why. They arrive
// as plain words worked out on the server, so the page stays cacheable.

/**
 * The Analytics property the container in the layout reports to. Named on each
 * event because the container passes on none of the page's own events unless
 * they say where they are going. If the container is ever pointed at another
 * property, this has to follow.
 */
const GA4_MEASUREMENT_ID = 'G-3RJ5BB0CCD';

/**
 * Not `ticket_click`: the property already makes an event of that name out of
 * every link that leaves an event page, and counts it as a key event. A second
 * one from here would double it.
 */
type InterestEvent = 'event_view' | 'event_ticket_click';

/**
 * Hands an event to the tag container's queue. It waits there while the
 * container loads, and goes nowhere when a blocker keeps it from loading.
 */
function sendInterest(event: InterestEvent, labels: InterestLabels): void {
  const queue = (window as { dataLayer?: unknown[] }).dataLayer;
  if (!queue) return;
  // Google's own snippet, down to `arguments`: the container tells a command
  // from data by its being an Arguments object, and passes over an array.
  const gtag = function () {
    queue.push(arguments);
  } as (...command: unknown[]) => void;
  gtag('event', event, { ...labels, send_to: GA4_MEASUREMENT_ID });
}

/** Reports that an event's page was opened. Draws nothing. */
export function EventViewed({ labels }: { labels: InterestLabels }) {
  const { event_topic, event_comuna, event_price } = labels;
  // By value: a refreshed page hands over a new object that says the same.
  useEffect(() => {
    sendInterest('event_view', { event_topic, event_comuna, event_price });
  }, [event_topic, event_comuna, event_price]);
  return null;
}

/** The link out to where the tickets are sold, reporting that it was followed. */
export function TicketLink({
  labels,
  children,
  ...link
}: AnchorHTMLAttributes<HTMLAnchorElement> & { labels: InterestLabels }) {
  const report = () => sendInterest('event_ticket_click', labels);
  return (
    <a
      {...link}
      onClick={report}
      // The middle button opens the link too, and is not a "click".
      onAuxClick={(event) => {
        if (event.button === 1) report();
      }}
    >
      {children}
    </a>
  );
}
