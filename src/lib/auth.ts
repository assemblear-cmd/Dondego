import { cache } from 'react';
import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { authSecret } from '@/lib/secret';
import { COOKIE_NAME } from '@/lib/session-cookie';

// "visitor" is the customer role. "admin" accounts are created by seed or
// directly in the DB — registration never accepts the admin role.
export type UserRole = 'visitor' | 'organizer' | 'admin';

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

function normalizeRole(role: unknown): UserRole {
  return role === 'organizer' || role === 'admin' ? role : 'visitor';
}

export async function hashPassword(pw: string): Promise<string> {
  return bcrypt.hash(pw, 10);
}

export async function verifyPassword(pw: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pw, hash);
}

let decoyHash: Promise<string> | undefined;

/**
 * Checks a sign-in password. With no account to check against it still runs
 * one bcrypt comparison, against a throwaway hash made the same way as a real
 * one, so an unknown email takes as long to reject as a wrong password and the
 * response time does not tell which addresses have accounts.
 */
export async function checkPassword(pw: string, hash: string | null | undefined): Promise<boolean> {
  if (hash) return verifyPassword(pw, hash);
  decoyHash ??= hashPassword(randomBytes(24).toString('base64url'));
  await verifyPassword(pw, await decoyHash);
  return false;
}

// Revoking sessions.
//
// A session token is a signed JWT that lives for 7 days, and a signature alone
// cannot be taken back. So each token also carries the account's
// `sessionVersion` (claim `sv`), and a token is only honoured while that still
// matches the row. Raising the number ends every session the account has, on
// every device, at once: a password reset, a password replaced at a Google
// sign-in, and "sign out on all devices" all do that (revokeSessions below).
//
// The price is one primary-key read per authenticated request. Anonymous
// readers never pay it — no token, no read — and the listing pages they get
// are cached without ever asking who is signed in. Within one request the
// answer is memoized (`sessionForToken`), so a page whose layout and body both
// ask who is signed in still reads the row once. The same read keeps the role
// current: an admin who is demoted stops being one on their next request, not
// when their token expires.

export async function signToken(user: SessionUser, sessionVersion: number): Promise<string> {
  return new SignJWT({ ...user, sv: sessionVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(authSecret());
}

export type SessionClaims = SessionUser & { sessionVersion: number };

/**
 * Checks a token's signature and expiry, and nothing else. Whether the session
 * is still current is resolveSession's question.
 */
export async function verifyToken(token: string): Promise<SessionClaims | null> {
  try {
    // Sessions are only ever signed with HS256 (signToken above), so that is
    // the only algorithm accepted back.
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ['HS256'] });
    return {
      id: String(payload.id),
      email: String(payload.email),
      name: String(payload.name),
      role: normalizeRole(payload.role),
      // A token from before versions existed carries none. It reads as 0, the
      // column's default, so it stays valid until the account's first revocation.
      sessionVersion:
        typeof payload.sv === 'number' && Number.isSafeInteger(payload.sv) ? payload.sv : 0,
    };
  } catch {
    return null;
  }
}

/**
 * The signed-in account behind a token, or null when the token is forged,
 * expired, revoked, or names an account that no longer exists. Identity comes
 * from the token; email, name and role come from the row as it is now.
 */
export async function resolveSession(token: string): Promise<SessionUser | null> {
  const claims = await verifyToken(token);
  if (!claims) return null;

  const account = await prisma.user.findUnique({
    where: { id: claims.id },
    select: { email: true, name: true, role: true, sessionVersion: true },
  });
  if (!account || account.sessionVersion !== claims.sessionVersion) return null;

  return {
    id: claims.id,
    email: account.email,
    name: account.name,
    role: normalizeRole(account.role),
  };
}

const sessionForToken = cache(resolveSession);

/**
 * Ends every session the account holds, everywhere, and returns the new
 * version for the token the caller may issue next. Pass the transaction the
 * password change runs in, so the two land together.
 */
export async function revokeSessions(
  db: Pick<Prisma.TransactionClient, 'user'>,
  userId: string
): Promise<number> {
  const updated = await db.user.update({
    where: { id: userId },
    data: { sessionVersion: { increment: 1 } },
    select: { sessionVersion: true },
  });
  return updated.sessionVersion;
}

/**
 * Extracts the JWT from an `Authorization: Bearer <token>` header value.
 * Pure so the parsing rules are unit-testable.
 */
export function bearerToken(headerValue: string | null | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  const token = match?.[1]?.trim();
  return token ? token : null;
}

// Mobile clients authenticate with `Authorization: Bearer <jwt>` (same JWT
// the cookie carries); the web keeps using the httpOnly cookie. The header
// wins when both are present.
export async function getCurrentUser(): Promise<SessionUser | null> {
  const fromHeader = bearerToken((await headers()).get('authorization'));
  const token = fromHeader ?? (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  return sessionForToken(token);
}

export async function setAuthCookie(token: string): Promise<void> {
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearAuthCookie(): Promise<void> {
  (await cookies()).set(COOKIE_NAME, '', {
    httpOnly: true,
    path: '/',
    maxAge: 0,
  });
}
