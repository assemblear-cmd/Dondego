import { createHash, randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';
import { hashPassword, revokeSessions } from '@/lib/auth';
import {
  PASSWORD_RESET_LINK_MINUTES,
  sendPasswordResetEmail,
} from '@/lib/email/password-reset-email';

// "Forgot your password?"
//
// The link carries a random token; the database keeps only its SHA-256, so a
// leaked copy of the table opens nothing. A token is single-use, expires after
// PASSWORD_RESET_TTL_MS, and asking again retires any older link for the same
// account. Setting the new password raises the account's session version
// (src/lib/auth.ts), which ends every session it had — including whichever one
// a person who knew the old password may be holding.
//
// Whether an address has an account is never revealed: the request route
// answers the same way for both, and does the lookup and the mailing after the
// response has gone (see src/app/api/auth/password-reset/request/route.ts).

export const PASSWORD_RESET_TTL_MS = PASSWORD_RESET_LINK_MINUTES * 60 * 1000;

/** Cookie the emailed link drops the token into, scoped to the reset routes. */
export const PASSWORD_RESET_COOKIE = 'pw_reset';
export const PASSWORD_RESET_COOKIE_PATH = '/api/auth/password-reset';

/** 32 random bytes, base64url: 43 characters. */
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export function newPasswordResetToken(): string {
  return randomBytes(32).toString('base64url');
}

export function isPasswordResetTokenShape(value: string | null | undefined): value is string {
  return typeof value === 'string' && TOKEN_RE.test(value);
}

export function hashPasswordResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Mails a reset link if the address belongs to an account, and does nothing
 * otherwise. Callers must not let the outcome reach the person asking.
 */
export async function requestPasswordReset(email: string, now: Date = new Date()): Promise<void> {
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
    select: { id: true, email: true },
  });
  if (!user) return;

  const token = newPasswordResetToken();
  await prisma.$transaction([
    // Only the newest link works: asking again retires the ones before it.
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashPasswordResetToken(token),
        expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
      },
    }),
  ]);

  await sendPasswordResetEmail(user.email, token);
}

export type PasswordResetOutcome = 'reset' | 'invalid';

/**
 * Sets a new password with a reset token. A token that is unknown, already
 * spent, or past its expiry is 'invalid' — one answer for all three, since the
 * person holding it can do the same thing about each: ask for a new link.
 */
export async function resetPassword(
  token: string,
  newPassword: string,
  now: Date = new Date()
): Promise<PasswordResetOutcome> {
  if (!isPasswordResetTokenShape(token)) return 'invalid';
  const tokenHash = hashPasswordResetToken(token);
  // Hashed before the transaction opens, so bcrypt's deliberate slowness never
  // holds a row lock.
  const passwordHash = await hashPassword(newPassword);

  return prisma.$transaction(async (tx) => {
    const record = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true },
    });
    if (!record) return 'invalid';

    // Spending the token is the guard. The update only matches a token that is
    // unused and unexpired, and of two requests racing with the same one, the
    // second waits on the row and then matches nothing.
    const spent = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (spent.count !== 1) return 'invalid';

    await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
    await revokeSessions(tx, record.userId);
    await tx.passwordResetToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: now },
    });
    return 'reset';
  });
}
