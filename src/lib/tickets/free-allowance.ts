// Rationing rules for free tickets to DondeGO-native events. A free ticket
// costs nothing, so the only thing standing between an event and a bot-filled
// guest list is who the seat is issued to:
//
//   * one ticket per attendee — the (name, email) pair holds a single seat;
//   * a guest checkout (no DondeGO account) may take exactly one ticket;
//   * a signed-in buyer may take up to three per email, and has to name every
//     attendee so each seat belongs to a real person.
//
// The rules are pure functions with no Prisma or React in sight: the checkout
// route enforces them and the purchase widget mirrors them, both from here, so
// the UI can never promise a limit the server will refuse.

export const FREE_GUEST_TICKET_LIMIT = 1;
export const FREE_ACCOUNT_TICKET_LIMIT = 3;

/** Free tickets one buyer may hold per event, by sign-in state. */
export function freeTicketLimit(isSignedIn: boolean): number {
  return isSignedIn ? FREE_ACCOUNT_TICKET_LIMIT : FREE_GUEST_TICKET_LIMIT;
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
  /** Whether the checkout is running under a DondeGO account. */
  isSignedIn: boolean;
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
  const { isSignedIn, quantity, alreadyIssued } = input;
  if (quantity < 1) {
    return { ok: false, status: 400, error: 'Select at least one ticket.' };
  }

  const limit = freeTicketLimit(isSignedIn);

  // A guest gets exactly one seat. Asking for more is not a hard "no" — it is
  // an invitation to sign in, so the message says how to get the other two.
  if (quantity > 1 && !isSignedIn) {
    return {
      ok: false,
      status: 401,
      error: `Free events give one ticket per person. Sign in to your DondeGO account to get up to ${FREE_ACCOUNT_TICKET_LIMIT}.`,
    };
  }
  if (quantity > limit) {
    return {
      ok: false,
      status: 400,
      error: `Free tickets are limited to ${plural(limit, 'ticket', 'tickets')} per email for this event.`,
    };
  }
  // A signed-in buyer is counted by account, not just by the address typed
  // into the form, so the message says "account" rather than blaming an email
  // that may be brand new.
  const holder = isSignedIn ? 'Your DondeGO account' : 'This email';
  if (alreadyIssued >= limit) {
    return {
      ok: false,
      status: 409,
      error: isSignedIn
        ? `${holder} already holds the maximum of ${plural(limit, 'free ticket', 'free tickets')} for this event.`
        : 'This email already has a free ticket for this event. Sign in to your DondeGO account to get tickets for others.',
    };
  }
  if (alreadyIssued + quantity > limit) {
    const left = limit - alreadyIssued;
    return {
      ok: false,
      status: 409,
      error: `${holder} already holds ${plural(alreadyIssued, 'free ticket', 'free tickets')} for this event — ${plural(left, 'ticket', 'tickets')} left.`,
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
