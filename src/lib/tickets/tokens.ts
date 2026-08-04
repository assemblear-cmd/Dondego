import { randomBytes } from 'crypto';

// QR payload format: "DGO1.<token>". The token is 24 random bytes
// (base64url), unguessable, stored uniquely on the ticket and carrying no
// personal data. Verification happens server-side against the DB row.
export const QR_PREFIX = 'DGO1.';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

// Zero-width joiners, bidi marks and the BOM ride along when a code is copied
// out of a chat app or a PDF. They are invisible, so a human sees a valid code
// that never matches.
const INVISIBLE = /[​-‏‪-‮⁠-⁤﻿]/g;

export function generateTicketToken(): string {
  return randomBytes(24).toString('base64url');
}

export function qrPayloadForToken(token: string): string {
  return `${QR_PREFIX}${token}`;
}

/**
 * QR payload gate for API responses: only ISSUED/CHECKED_IN tickets expose a
 * scannable payload (web parity — the QR is disabled for cancelled, refunded,
 * expired, and invalidated tickets). Pure for unit testing.
 */
export function ticketQrPayload(status: string, token: string): string | null {
  return status === 'ISSUED' || status === 'CHECKED_IN' ? qrPayloadForToken(token) : null;
}

/**
 * Strips what surrounds a code on its way in: invisible marks, wrapping
 * quotes or brackets, and whitespace. The token itself is case-sensitive
 * base64url, so nothing here changes case.
 */
function clean(input: string): string {
  return input
    .replace(INVISIBLE, '')
    .trim()
    .replace(/^["'`<([]+/, '')
    .replace(/["'`>)\]]+$/, '')
    .trim();
}

/** Case-insensitive match on the "DGO1." prefix only — the token keeps its case. */
function stripPrefix(value: string): string | null {
  return value.slice(0, QR_PREFIX.length).toUpperCase() === QR_PREFIX
    ? value.slice(QR_PREFIX.length).trim()
    : null;
}

/**
 * Extracts a ticket token from whatever the scanner produced: the canonical
 * "DGO1.<token>" payload, a bare token pasted manually, or a URL that carries
 * the token in its query, fragment, or last path segment. Returns null when
 * nothing token-shaped is found.
 */
export function extractToken(input: string): string | null {
  const raw = clean(input);
  if (!raw) return null;

  const unprefixed = stripPrefix(raw);
  if (unprefixed !== null) {
    return TOKEN_PATTERN.test(unprefixed) ? unprefixed : null;
  }

  if (raw.includes('://')) {
    try {
      const url = new URL(raw);
      // The fragment never reaches searchParams, and some QR generators park
      // the payload there to keep it out of server logs.
      const hash = url.hash.replace(/^#/, '');
      const candidates = [
        url.searchParams.get('token'),
        new URLSearchParams(hash).get('token'),
        hash,
        url.pathname.split('/').filter(Boolean).pop() ?? '',
      ];
      for (const candidate of candidates) {
        if (!candidate) continue;
        const value = stripPrefix(candidate) ?? candidate;
        if (TOKEN_PATTERN.test(value)) return value;
      }
      return null;
    } catch {
      return null;
    }
  }

  return TOKEN_PATTERN.test(raw) ? raw : null;
}
