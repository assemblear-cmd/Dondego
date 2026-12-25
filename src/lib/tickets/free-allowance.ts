// Rationing rules for free tickets to DondeGO-native events. A free ticket
// costs nothing, so the only thing standing between an event and a bot-filled
// guest list is who the seat is issued to:
//
//   * an order made only of free tickets needs a DondeGO account whose email
//     has been confirmed — an address nobody had to prove costs nothing to
//     invent, so it cannot be what a seat is rationed by;
//   * one ticket per attendee — the (name, email) pair holds a single seat;
//   * an account may take up to three per event, and has to name every
//     attendee so each seat belongs to a real person;
//   * every free ticket type has a per-order cap, set by the organizer or
//     FREE_TYPE_ORDER_LIMIT, which also bounds the free seats riding along
//     in a paid order ("adult paid + kids free").
//
// The rules are pure functions with no Prisma or React in sight: the checkout
// route enforces them and the purchase widget mirrors them, both from here, so
// the UI can never promise a limit the server will refuse.

/** Free tickets one account may hold per event, in free orders. */
export const FREE_ACCOUNT_TICKET_LIMIT = 3;
/** Seats of one free ticket type per order when the organizer set no cap. */
export const FREE_TYPE_ORDER_LIMIT = 4;

/** Who is asking for free seats: the only one who gets them is `verified`. */
export type FreeTicketHolder = 'guest' | 'unverified' | 'verified';

/**
 * The most seats of one ticket type a single order may take. A free type
 * always has a cap; a paid one only when the organizer set it.
 */
export function perOrderLimitFor(type: { priceCents: number; perOrderLimit: number | null }): number | null {
  if (type.priceCents === 0) return type.perOrderLimit ?? FREE_TYPE_ORDER_LIMIT;
  return type.perOrderLimit;
}

/** Collapses inner whitespace so " Ana   Díaz " and "Ana Díaz" are one name. */
export function normalizeAttendeeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/** Comparison key for attendee names — same person regardless of casing. */
export function attendeeNameKey(name: string): string {
  return normalizeAttendeeName(name).toLocaleLowerCase();
}

const MIN_NAME_LENGTH = 2;

export type FreeAllowanceInput = {
  /** The account the checkout runs under, and whether its email is confirmed. */
  holder: FreeTicketHolder;
  /** Buyer name from the form — stands in as the attendee for a single seat. */
  buyerName: string;
  /** Seats requested in this order, across every free ticket type. */
  quantity: number;
  /** One attendee name per seat, in seat order. Empty for a single seat. */
  attendeeNames: string[];
  /** Live tickets this email already holds for the event. */
  alreadyIssued: number;
  /** Attendee names on those tickets. */
  existingNames: string[];
};

export type FreeAllowanceResult =
  | { ok: true; names: string[] }
  | { ok: false; status: number; error: string };

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Decides whether a free order may be issued and, if so, returns the
 * normalized attendee name for every seat in seat order.
 */
export function checkFreeAllowance(input: FreeAllowanceInput): FreeAllowanceResult {
  const { holder, quantity, alreadyIssued } = input;
  if (quantity < 1) {
    return { ok: false, status: 400, error: 'Select at least one ticket.' };
  }

  // Not a hard "no" — each message says what unlocks the seats.
  if (holder === 'guest') {
    return {
      ok: false,
      status: 401,
      error: `Free tickets need a DondeGO account. Sign in to get up to ${FREE_ACCOUNT_TICKET_LIMIT}.`,
    };
  }
  if (holder === 'unverified') {
    return {
      ok: false,
      status: 403,
      error: 'Confirm your email address to get free tickets — use the link we sent you, or ask for a new one.',
    };
  }

  const limit = FREE_ACCOUNT_TICKET_LIMIT;
  if (quantity > limit) {
    return {
      ok: false,
      status: 400,
      error: `Free tickets are limited to ${plural(limit, 'ticket', 'tickets')} per account for this event.`,
    };
  }
  // The buyer is counted by account, not just by the address typed into the
  // form, so the message says "account" rather than blaming an email that may
  // be brand new.
  if (alreadyIssued >= limit) {
    return {
      ok: false,
      status: 409,
      error: `Your DondeGO account already holds the maximum of ${plural(limit, 'free ticket', 'free tickets')} for this event.`,
    };
  }
  if (alreadyIssued + quantity > limit) {
    const left = limit - alreadyIssued;
    return {
      ok: false,
      status: 409,
      error: `Your DondeGO account already holds ${plural(alreadyIssued, 'free ticket', 'free tickets')} for this event — ${plural(left, 'ticket', 'tickets')} left.`,
    };
  }

  // One seat needs no attendee list: the buyer is the attendee.
  const supplied = input.attendeeNames.filter((name) => name.trim().length > 0);
  const rawNames = quantity === 1 && supplied.length === 0 ? [input.buyerName] : input.attendeeNames;

  if (rawNames.length !== quantity) {
    return {
      ok: false,
      status: 400,
      error: 'Enter the name of the person attending on each ticket.',
    };
  }

  const names = rawNames.map(normalizeAttendeeName);
  if (names.some((name) => name.length < MIN_NAME_LENGTH)) {
    return {
      ok: false,
      status: 400,
      error: 'Enter the name of the person attending on each ticket.',
    };
  }

  // Every seat is a different person — within this order and against whatever
  // the buyer already holds. The two cases read differently to the buyer: one
  // is a slip in the form they are filling, the other is a ticket that exists.
  const held = new Set(input.existingNames.map(attendeeNameKey));
  const inOrder = new Set<string>();
  for (const name of names) {
    const key = attendeeNameKey(name);
    if (held.has(key)) {
      return {
        ok: false,
        status: 409,
        error: `"${name}" already has a ticket for this event. Each ticket goes to a different person.`,
      };
    }
    if (inOrder.has(key)) {
      return {
        ok: false,
        status: 400,
        error: `"${name}" is listed on more than one ticket. Each ticket goes to a different person.`,
      };
    }
    inOrder.add(key);
  }

  return { ok: true, names };
}
