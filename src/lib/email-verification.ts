import { createHmac, timingSafeEqual } from 'crypto';
import { authSecret } from '@/lib/secret';

// Proof that an account controls the address on it.
//
// This gates exactly one thing: the rules that hand an object over because its
// address *matches* the caller's — guest tickets (src/lib/tickets/my-tickets.ts),
// scanner grants (src/lib/authz.ts) and checkout results
// (src/lib/payments/order-access.ts). Registering, signing in and buying never
// wait on it, so mail staying optional infrastructure (src/lib/email/transport.ts)
// costs nobody their account. Only the claim is withheld until the address is
// proven, because an unproven address is exactly what let someone register a
// stranger's email and inherit their tickets, QR codes included.
//
// The link carries a signed token rather than a stored row: no table, no expiry
// sweep, and changing the address invalidates every outstanding link on its
// own, because the address is part of what was signed.

export const EMAIL_VERIFICATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function signature(userId: string, email: string, expiresAtMs: number): string {
  return createHmac('sha256', authSecret())
    .update(`${userId}:${email.toLowerCase()}:${expiresAtMs}`)
    .digest('base64url');
}

export function emailVerificationToken(userId: string, email: string, expiresAt: Date): string {
  const expiresAtMs = expiresAt.getTime();
  return `${userId}.${expiresAtMs}.${signature(userId, email, expiresAtMs)}`;
}

export type ParsedEmailVerification = { userId: string; expiresAt: Date };

/**
 * Splits a token into the parts needed to look the account up. Says nothing
 * about validity — the signature can only be checked once the address
 * currently on that account is known.
 */
export function parseEmailVerificationToken(
  raw: string | null | undefined
): ParsedEmailVerification | null {
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [userId, expiresAtRaw, sig] = parts;
  if (!userId || !sig) return null;
  const expiresAtMs = Number(expiresAtRaw);
  if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs <= 0) return null;
  return { userId, expiresAt: new Date(expiresAtMs) };
}

export type EmailVerificationVerdict = 'valid' | 'expired' | 'invalid';

/**
 * Checks a token against the address currently on the account.
 *
 * The signature is tested before the clock, so a forged token reads as
 * "invalid" whatever expiry it claims — only a token we really issued can earn
 * the "expired" answer that offers the user a fresh link.
 */
export function checkEmailVerificationToken(
  raw: string | null | undefined,
  email: string,
  now: Date = new Date()
): EmailVerificationVerdict {
  const parsed = parseEmailVerificationToken(raw);
  if (!parsed || !raw) return 'invalid';

  const expected = Buffer.from(signature(parsed.userId, email, parsed.expiresAt.getTime()));
  const supplied = Buffer.from(raw.split('.')[2] as string);
  // timingSafeEqual throws on a length mismatch, and an HMAC's length is public.
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return 'invalid';
  }

  return parsed.expiresAt.getTime() <= now.getTime() ? 'expired' : 'valid';
}
