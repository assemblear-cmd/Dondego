import { createHmac, timingSafeEqual } from 'crypto';
import { authSecret } from '@/lib/secret';

// Who may read a checkout result.
//
// The order id on its own must never be enough. It is a cuid, so the timestamp
// prefix it carries makes neighbouring ids guessable; it is printed to the
// buyer as the order reference on the ticket page; and it travels in a URL
// through browser history, referrers and access logs. Anyone who came by one
// could otherwise read which event was bought, how many tickets, for how much,
// and whether the payment went through.
//
// A guest checkout has no account to check against, so the redirect back from
// Stripe (and the one the free-ticket flow follows) carries a token instead: an
// HMAC of the order id under this app's own signing key, minted when the order
// is created. Signed-in buyers and admins are recognised from the order itself
// and never need it.

export function orderResultToken(orderId: string): string {
  return createHmac('sha256', authSecret()).update(orderId).digest('base64url');
}

/** Constant-time comparison, so a wrong guess leaks nothing about the right one. */
export function orderResultTokenValid(
  orderId: string,
  token: string | null | undefined
): boolean {
  if (!token) return false;
  const expected = Buffer.from(orderResultToken(orderId));
  const supplied = Buffer.from(token);
  // timingSafeEqual throws on a length mismatch, and the length of an HMAC is
  // public anyway.
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export type OrderResultViewer = {
  id: string;
  email: string;
  role: string;
  /** Proven control of the address — see src/lib/email-verification.ts. */
  emailVerified: boolean;
} | null;

export type OrderResultSubject = {
  id: string;
  userId: string | null;
  buyerEmail: string;
};

/**
 * Access decision for /checkout/result. Kept pure — no Prisma, no next/headers
 * — so the rule itself is unit-testable.
 *
 * The email match mirrors `ownsTicket` (src/lib/tickets/my-tickets.ts) so the
 * two surfaces agree on what "your order" means: a visitor who checked out as a
 * guest and registered afterwards still reaches their own result page — once
 * the address behind that claim has been verified.
 */
export function canViewOrderResult(
  order: OrderResultSubject,
  viewer: OrderResultViewer,
  token: string | null | undefined
): boolean {
  if (orderResultTokenValid(order.id, token)) return true;
  if (!viewer) return false;
  if (viewer.role === 'admin') return true;
  if (order.userId !== null && order.userId === viewer.id) return true;
  return viewer.emailVerified && order.buyerEmail.toLowerCase() === viewer.email.toLowerCase();
}
