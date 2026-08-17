import type { Prisma } from '@prisma/client';

// Everything the "my tickets" surfaces share: who owns a ticket, how a ticket's
// state reads to the buyer (not to the door), and how a flat ticket list turns
// into the per-event sections the account page renders. Kept free of React and
// of Prisma runtime imports so it stays unit-testable.

/** A ticket the buyer can still walk in with. */
export const LIVE_TICKET_STATUSES = ['ISSUED', 'CHECKED_IN'] as const;

export function isTicketLive(status: string): boolean {
  return (LIVE_TICKET_STATUSES as readonly string[]).includes(status);
}

const TICKET_STATUS_LABELS = {
  en: {
    ISSUED: 'Valid',
    CHECKED_IN: 'Checked in',
    CANCELLED: 'Cancelled',
    REFUNDED: 'Refunded',
    EXPIRED: 'Expired',
    INVALIDATED: 'Invalidated',
  },
  es: {
    ISSUED: 'Válida',
    CHECKED_IN: 'Usada',
    CANCELLED: 'Anulada',
    REFUNDED: 'Reembolsada',
    EXPIRED: 'Vencida',
    INVALIDATED: 'Invalidada',
  },
} as const;

export type TicketStatusLabelLocale = keyof typeof TICKET_STATUS_LABELS;

/**
 * Buyer-facing wording for a ticket status. `ISSUED` reads as "Valid" because
 * nobody who bought a ticket thinks of it as "issued" — they want to know
 * whether it still gets them in.
 */
export function ticketStatusLabel(status: string, locale: TicketStatusLabelLocale = 'en'): string {
  const labels = TICKET_STATUS_LABELS[locale] ?? TICKET_STATUS_LABELS.en;
  return labels[status as keyof typeof labels] ?? status.replace(/_/g, ' ');
}

export type TicketStatusTone = 'success' | 'neutral' | 'danger';

export function ticketStatusTone(status: string): TicketStatusTone {
  if (status === 'ISSUED') return 'success';
  if (status === 'CHECKED_IN') return 'neutral';
  return 'danger';
}

/**
 * Who is asking, and whether they have proven the address they ask with
 * (src/lib/email-verification.ts). Build it with `claimIdentity` from
 * src/lib/authz.ts rather than by hand.
 */
export type TicketOwnerIdentity = { id: string; email: string; emailVerified: boolean };

/**
 * Tickets bought while logged in (`ownerUserId` / the order's user) plus guest
 * purchases made with the same email before registering — a buyer who checks
 * out as a guest and signs up afterwards still finds them in the account.
 *
 * That last claim rests on an address rather than on an account, so it only
 * counts once the address is verified: registration does not check the inbox,
 * and an unverified match would let anyone sign up as a guest buyer and inherit
 * their tickets, live QR codes included.
 */
export function myTicketsWhere(user: TicketOwnerIdentity): Prisma.TicketWhereInput {
  const claims: Prisma.TicketWhereInput[] = [
    { ownerUserId: user.id },
    { order: { userId: user.id } },
  ];
  if (user.emailVerified) {
    claims.push({ order: { buyerEmail: { equals: user.email, mode: 'insensitive' } } });
  }
  return { OR: claims };
}

/** Same rule as {@link myTicketsWhere}, applied to a ticket already loaded. */
export function ownsTicket(
  ticket: { ownerUserId: string | null; order: { userId: string | null; buyerEmail: string } },
  user: TicketOwnerIdentity
): boolean {
  if (ticket.ownerUserId === user.id) return true;
  if (ticket.order.userId === user.id) return true;
  return user.emailVerified && ticket.order.buyerEmail.toLowerCase() === user.email.toLowerCase();
}

export type GroupableTicket = {
  id: string;
  status: string;
  event: { id: string; startsAt: Date };
};

export type TicketEventGroup<T extends GroupableTicket> = {
  event: T['event'];
  tickets: T[];
  /** Tickets in this group that still get someone through the door. */
  liveCount: number;
};

export type TicketSections<T extends GroupableTicket> = {
  upcoming: TicketEventGroup<T>[];
  past: TicketEventGroup<T>[];
};

/**
 * Collapses a flat ticket list into one card per event: four tickets to the
 * same show are one entry with four QR codes under it, not four rows saying
 * the same thing. Upcoming events run soonest-first (the next door you walk
 * through is the one you need), past events most-recent-first.
 */
export function groupTicketsByEvent<T extends GroupableTicket>(
  tickets: T[],
  now: Date = new Date()
): TicketSections<T> {
  const groups = new Map<string, TicketEventGroup<T>>();

  for (const ticket of tickets) {
    const existing = groups.get(ticket.event.id);
    if (existing) {
      existing.tickets.push(ticket);
      if (isTicketLive(ticket.status)) existing.liveCount += 1;
    } else {
      groups.set(ticket.event.id, {
        event: ticket.event,
        tickets: [ticket],
        liveCount: isTicketLive(ticket.status) ? 1 : 0,
      });
    }
  }

  const upcoming: TicketEventGroup<T>[] = [];
  const past: TicketEventGroup<T>[] = [];
  for (const group of groups.values()) {
    (group.event.startsAt.getTime() >= now.getTime() ? upcoming : past).push(group);
  }

  upcoming.sort((a, b) => a.event.startsAt.getTime() - b.event.startsAt.getTime());
  past.sort((a, b) => b.event.startsAt.getTime() - a.event.startsAt.getTime());

  return { upcoming, past };
}
