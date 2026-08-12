import { isEventEditable } from '@/lib/event-status';

// Wire shapes for the /api/v1/organizer endpoints — the read side of the
// organizer console for the Android app. The web console renders the same data
// straight from Prisma inside Server Components, so these routes exist purely
// to hand mobile the same numbers over HTTP.
//
// Status strings stay raw (DRAFT/SUBMITTED/...) rather than pre-localized: the
// app has its own en/es label tables and picks by device language, exactly like
// `eventStatusLabel` does on the web.
//
// Mutations are NOT duplicated here. The app posts to the existing
// /api/organizer/* routes, which already accept `Authorization: Bearer` via
// getCurrentUser() — so validation, ledger writes and the moderation state
// machine keep exactly one implementation.

export type MobileOrganizerEvent = {
  id: string;
  title: string;
  status: string;
  startsAt: string | null;
  endsAt: string | null;
  isFree: boolean;
  coverImage: string | null;
  editable: boolean;
};

type OrganizerEventRow = {
  id: string;
  title: string;
  status: string;
  startsAt: Date;
  endsAt?: Date;
  isFree?: boolean;
  coverImage?: string;
};

export function mobileOrganizerEvent(event: OrganizerEventRow): MobileOrganizerEvent {
  return {
    id: event.id,
    title: event.title,
    status: event.status,
    startsAt: event.startsAt.toISOString(),
    endsAt: event.endsAt?.toISOString() ?? null,
    isFree: event.isFree ?? false,
    // An empty cover means "no poster chosen", which the app renders as the
    // black title card — the same fallback the web uses.
    coverImage: event.coverImage?.trim() ? event.coverImage : null,
    editable: isEventEditable(event.status),
  };
}

export type MobilePayoutRequest = {
  id: string;
  eventId: string;
  eventTitle: string;
  amountClp: number;
  status: string;
  notes: string | null;
  adminNotes: string | null;
  createdAt: string;
  paidAt: string | null;
  cancellable: boolean;
};

// Mirrors the organizer-side cancel gate in /api/organizer/payouts/[id]; the
// route re-checks it, this only decides whether the app draws the button.
const CANCELLABLE_PAYOUT_STATUSES = ['PENDING', 'IN_REVIEW'];

export function mobilePayoutRequest(payout: {
  id: string;
  eventId: string;
  amountClp: number;
  status: string;
  notes?: string | null;
  adminNotes?: string | null;
  createdAt: Date;
  paidAt?: Date | null;
  event?: { title: string };
}): MobilePayoutRequest {
  return {
    id: payout.id,
    eventId: payout.eventId,
    eventTitle: payout.event?.title ?? '',
    amountClp: payout.amountClp,
    status: payout.status,
    notes: payout.notes ?? null,
    adminNotes: payout.adminNotes ?? null,
    createdAt: payout.createdAt.toISOString(),
    paidAt: payout.paidAt?.toISOString() ?? null,
    cancellable: CANCELLABLE_PAYOUT_STATUSES.includes(payout.status),
  };
}

export type MobileOrganizerAttendee = {
  id: string;
  name: string;
  email: string;
  checkedIn: boolean;
  checkedInAt: string | null;
};

/** Minimal attendee row exposed to an event owner; QR tokens are never sent. */
export function mobileOrganizerAttendee(ticket: {
  id: string;
  status: string;
  attendeeName?: string | null;
  attendeeEmail?: string | null;
  checkedInAt?: Date | null;
  order: { buyerName: string; buyerEmail: string };
}): MobileOrganizerAttendee {
  return {
    id: ticket.id,
    name: ticket.attendeeName?.trim() || ticket.order.buyerName,
    email: ticket.attendeeEmail?.trim() || ticket.order.buyerEmail,
    checkedIn: ticket.status === 'CHECKED_IN',
    checkedInAt: ticket.checkedInAt?.toISOString() ?? null,
  };
}
