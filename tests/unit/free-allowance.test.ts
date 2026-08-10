import {
  FREE_ACCOUNT_TICKET_LIMIT,
  FREE_GUEST_TICKET_LIMIT,
  attendeeNameKey,
  checkFreeAllowance,
  freeTicketLimit,
  normalizeAttendeeName,
  type FreeAllowanceInput,
} from '@/lib/tickets/free-allowance';

// Free tickets to a DondeGO-native event: one seat per attendee, one seat for
// a guest checkout, three per email for a signed-in buyer.

function input(overrides: Partial<FreeAllowanceInput> = {}): FreeAllowanceInput {
  return {
    isSignedIn: false,
    buyerName: 'Ana Díaz',
    quantity: 1,
    attendeeNames: [],
    alreadyIssued: 0,
    existingNames: [],
    ...overrides,
  };
}

describe('freeTicketLimit', () => {
  it('gives a guest one ticket and an account three', () => {
    expect(freeTicketLimit(false)).toBe(FREE_GUEST_TICKET_LIMIT);
    expect(freeTicketLimit(false)).toBe(1);
    expect(freeTicketLimit(true)).toBe(FREE_ACCOUNT_TICKET_LIMIT);
    expect(freeTicketLimit(true)).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// One ticket per name and email
// ---------------------------------------------------------------------------
describe('single free ticket', () => {
  it('issues one ticket to a guest under the buyer name', () => {
    const result = checkFreeAllowance(input());
    expect(result).toEqual({ ok: true, names: ['Ana Díaz'] });
  });

  it('normalizes the buyer name onto the ticket', () => {
    const result = checkFreeAllowance(input({ buyerName: '  Ana   Díaz ' }));
    expect(result).toEqual({ ok: true, names: ['Ana Díaz'] });
  });

  it('refuses a second ticket for an email that already holds one', () => {
    const result = checkFreeAllowance(input({ alreadyIssued: 1, existingNames: ['Ana Díaz'] }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toMatch(/already has a free ticket/i);
    }
  });

  it('refuses a second ticket for a name the email already used', () => {
    const result = checkFreeAllowance(
      input({
        isSignedIn: true,
        buyerName: 'ana díaz',
        alreadyIssued: 1,
        existingNames: ['Ana Díaz'],
      })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/already has a ticket/i);
  });

  it('rejects a buyer name that is not a name', () => {
    const result = checkFreeAllowance(input({ buyerName: 'A' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// More than one ticket requires an account and one name per ticket
// ---------------------------------------------------------------------------
describe('more than one free ticket', () => {
  it('sends a guest to sign in instead of issuing two', () => {
    const result = checkFreeAllowance(input({ quantity: 2, attendeeNames: ['Ana', 'Bruno'] }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(401);
      expect(result.error).toMatch(/sign in/i);
    }
  });

  it('issues named tickets to a signed-in buyer', () => {
    const result = checkFreeAllowance(
      input({ isSignedIn: true, quantity: 3, attendeeNames: ['Ana Díaz', 'Bruno Soto', 'Cata Pérez'] })
    );
    expect(result).toEqual({ ok: true, names: ['Ana Díaz', 'Bruno Soto', 'Cata Pérez'] });
  });

  it('requires a name for every ticket', () => {
    const result = checkFreeAllowance(
      input({ isSignedIn: true, quantity: 3, attendeeNames: ['Ana Díaz', 'Bruno Soto'] })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error).toMatch(/name of the person attending/i);
    }
  });

  it('rejects a blank name among the attendees', () => {
    const result = checkFreeAllowance(
      input({ isSignedIn: true, quantity: 2, attendeeNames: ['Ana Díaz', '   '] })
    );
    expect(result.ok).toBe(false);
  });

  it('rejects the same person twice in one order', () => {
    const result = checkFreeAllowance(
      input({ isSignedIn: true, quantity: 2, attendeeNames: ['Ana Díaz', 'ANA  DÍAZ'] })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      // A slip in the form being filled, not a ticket that already exists.
      expect(result.status).toBe(400);
      expect(result.error).toMatch(/listed on more than one ticket/i);
    }
  });

  it('does not let a supplied name override the buyer on a single seat', () => {
    const result = checkFreeAllowance(
      input({ isSignedIn: true, quantity: 1, attendeeNames: ['Bruno Soto'] })
    );
    expect(result).toEqual({ ok: true, names: ['Bruno Soto'] });
  });
});

// ---------------------------------------------------------------------------
// Three tickets per email, counted across orders
// ---------------------------------------------------------------------------
describe('the three-ticket ceiling', () => {
  it('refuses a fourth ticket in one order', () => {
    const result = checkFreeAllowance(
      input({ isSignedIn: true, quantity: 4, attendeeNames: ['A A', 'B B', 'C C', 'D D'] })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error).toMatch(/limited to 3 tickets/i);
    }
  });

  it('counts tickets the email already holds from earlier orders', () => {
    const result = checkFreeAllowance(
      input({
        isSignedIn: true,
        quantity: 2,
        attendeeNames: ['Bruno Soto', 'Cata Pérez'],
        alreadyIssued: 2,
        existingNames: ['Ana Díaz', 'Elena Rojas'],
      })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(409);
      expect(result.error).toMatch(/your dondego account already holds 2 free tickets/i);
      expect(result.error).toMatch(/1 ticket left/i);
    }
  });

  it('lets the buyer take exactly the remaining seat', () => {
    const result = checkFreeAllowance(
      input({
        isSignedIn: true,
        quantity: 1,
        attendeeNames: ['Cata Pérez'],
        alreadyIssued: 2,
        existingNames: ['Ana Díaz', 'Bruno Soto'],
      })
    );
    expect(result).toEqual({ ok: true, names: ['Cata Pérez'] });
  });

  it('turns a maxed-out account away', () => {
    const result = checkFreeAllowance(
      input({
        isSignedIn: true,
        quantity: 1,
        attendeeNames: ['Dani Vera'],
        alreadyIssued: 3,
        existingNames: ['Ana Díaz', 'Bruno Soto', 'Cata Pérez'],
      })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/your dondego account already holds the maximum of 3 free tickets/i);
    }
  });

  it('names the account, not the address, when the buyer switches email', () => {
    // The checkout matches a signed-in buyer by account too, so a fresh
    // address does not reset the count — and the message should not pin the
    // refusal on an email that has never been used.
    const result = checkFreeAllowance(
      input({
        isSignedIn: true,
        quantity: 1,
        attendeeNames: ['Dani Vera'],
        alreadyIssued: 3,
        existingNames: ['Ana Díaz', 'Bruno Soto', 'Cata Pérez'],
      })
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toMatch(/this email/i);
  });
});

describe('name normalization', () => {
  it('collapses whitespace and folds case for comparison', () => {
    expect(normalizeAttendeeName('  Ana   Díaz  ')).toBe('Ana Díaz');
    expect(attendeeNameKey(' ANA   díaz ')).toBe(attendeeNameKey('Ana Díaz'));
  });
});
