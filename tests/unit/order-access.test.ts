import { describe, expect, it } from 'vitest';
import {
  canViewOrderResult,
  orderResultToken,
  orderResultTokenValid,
} from '@/lib/payments/order-access';

// The checkout result page used to answer to the order id alone, which made
// every order's event, ticket count and amount readable by anyone holding — or
// guessing — a cuid. These cover the rule that replaced it.

const order = { id: 'ord_1', userId: null, buyerEmail: 'Buyer@Example.com' };

describe('orderResultToken', () => {
  it('is stable for one order', () => {
    expect(orderResultToken('ord_1')).toBe(orderResultToken('ord_1'));
  });

  it('does not carry across orders', () => {
    expect(orderResultToken('ord_1')).not.toBe(orderResultToken('ord_2'));
    expect(orderResultTokenValid('ord_2', orderResultToken('ord_1'))).toBe(false);
  });

  it('never reveals the order id it was minted from', () => {
    expect(orderResultToken('ord_1')).not.toContain('ord_1');
  });

  it('accepts only the exact token', () => {
    const token = orderResultToken('ord_1');
    expect(orderResultTokenValid('ord_1', token)).toBe(true);
    expect(orderResultTokenValid('ord_1', `${token}x`)).toBe(false);
    expect(orderResultTokenValid('ord_1', token.slice(0, -1))).toBe(false);
    expect(orderResultTokenValid('ord_1', token.toUpperCase())).toBe(false);
  });

  it('treats a missing token as no token at all', () => {
    expect(orderResultTokenValid('ord_1', '')).toBe(false);
    expect(orderResultTokenValid('ord_1', null)).toBe(false);
    expect(orderResultTokenValid('ord_1', undefined)).toBe(false);
  });
});

describe('canViewOrderResult', () => {
  it('lets a guest through on the signed link checkout handed them', () => {
    expect(canViewOrderResult(order, null, orderResultToken(order.id))).toBe(true);
  });

  it('refuses a guest who only has the order id', () => {
    expect(canViewOrderResult(order, null, undefined)).toBe(false);
    expect(canViewOrderResult(order, null, 'not-a-token')).toBe(false);
  });

  it('refuses a signed-in stranger who pasted someone else´s order id', () => {
    const stranger = {
      id: 'u2',
      email: 'stranger@example.com',
      role: 'visitor',
      emailVerified: true,
    };
    expect(canViewOrderResult(order, stranger, undefined)).toBe(false);
    // A token minted for a different order is worth no more than none.
    expect(canViewOrderResult(order, stranger, orderResultToken('ord_2'))).toBe(false);
  });

  it('refuses an organizer who did not buy the order', () => {
    // Selling the event is not the same as owning a buyer´s receipt.
    const organizer = {
      id: 'org_1',
      email: 'organizer@example.com',
      role: 'organizer',
      emailVerified: true,
    };
    expect(canViewOrderResult(order, organizer, undefined)).toBe(false);
  });

  it('accepts the buyer who checked out signed in', () => {
    // Linked by account, so no address claim is involved and verification never
    // enters into it.
    const buyer = {
      id: 'u1',
      email: 'someone-else@example.com',
      role: 'visitor',
      emailVerified: false,
    };
    expect(canViewOrderResult({ ...order, userId: 'u1' }, buyer, undefined)).toBe(true);
  });

  it('accepts a guest purchase claimed by the same verified email, whatever the case', () => {
    const buyer = { id: 'u1', email: 'buyer@example.com', role: 'visitor', emailVerified: true };
    expect(canViewOrderResult(order, buyer, undefined)).toBe(true);
  });

  it('refuses that same claim while the address is unverified', () => {
    // Anyone can register a stranger´s address; only confirming it proves the
    // inbox is theirs.
    const squatter = { id: 'u9', email: 'buyer@example.com', role: 'visitor', emailVerified: false };
    expect(canViewOrderResult(order, squatter, undefined)).toBe(false);
  });

  it('does not treat an unclaimed order as anyone´s', () => {
    const viewer = { id: 'u1', email: 'stranger@example.com', role: 'visitor', emailVerified: true };
    expect(canViewOrderResult({ ...order, userId: null }, viewer, undefined)).toBe(false);
  });

  it('accepts an admin settling a dispute', () => {
    const admin = { id: 'adm_1', email: 'admin@example.com', role: 'admin', emailVerified: true };
    expect(canViewOrderResult(order, admin, undefined)).toBe(true);
  });
});
