import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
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

export async function signToken(user: SessionUser): Promise<string> {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(authSecret());
}

export async function verifyToken(token: string): Promise<SessionUser | null> {
  try {
    // Sessions are only ever signed with HS256 (signToken above), so that is
    // the only algorithm accepted back.
    const { payload } = await jwtVerify(token, authSecret(), { algorithms: ['HS256'] });
    return {
      id: String(payload.id),
      email: String(payload.email),
      name: String(payload.name),
      role: normalizeRole(payload.role),
    };
  } catch {
    return null;
  }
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
  if (fromHeader) return verifyToken(fromHeader);
  const value = (await cookies()).get(COOKIE_NAME)?.value;
  if (!value) return null;
  return verifyToken(value);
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
