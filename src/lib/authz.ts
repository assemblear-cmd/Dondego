import type { Prisma } from '@prisma/client';
import type { SessionUser } from '@/lib/auth';
import { getCurrentUser } from '@/lib/auth';
import { ApiError } from '@/lib/api-error';
import { prisma } from '@/lib/prisma';

export function isAdmin(user: Pick<SessionUser, 'role'> | null): boolean {
  return user?.role === 'admin';
}

// Admins can do everything an organizer can.
export function isOrganizer(user: Pick<SessionUser, 'role'> | null): boolean {
  return user?.role === 'organizer' || isAdmin(user);
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new ApiError(401, 'Authentication required.');
  return user;
}

// Every logged-in user can create and manage their own events — there is no
// separate "organizer" account. Per-event access is still enforced by
// requireEventOwnership, so a user can only touch events they own (admins
// bypass ownership). Kept as a named alias so the organizer routes read clearly.
export async function requireOrganizer(): Promise<SessionUser> {
  return requireUser();
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!isAdmin(user)) throw new ApiError(403, 'Admin access required.');
  return user;
}

/**
 * Whether the account has proven it controls its address
 * (src/lib/email-verification.ts).
 *
 * Read from the database rather than from the session: a JWT minted before the
 * user clicked the link would otherwise keep their own tickets out of reach
 * until they signed in again.
 */
export async function hasVerifiedEmail(userId: string): Promise<boolean> {
  const record = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerifiedAt: true },
  });
  return record?.emailVerifiedAt != null;
}

/** The session plus that proof — the identity the email-match rules take. */
export type ClaimIdentity = SessionUser & { emailVerified: boolean };

/**
 * Loads the identity used wherever something is handed over because its address
 * matches the caller's: guest tickets, scanner grants, checkout results.
 */
export async function claimIdentity(user: SessionUser): Promise<ClaimIdentity> {
  return { ...user, emailVerified: await hasVerifiedEmail(user.id) };
}

/**
 * Which scanner-access rows count as this caller's. A grant addressed to an
 * email only becomes theirs once that address is proven — otherwise registering
 * an invited staff address would hand a stranger the power to check tickets in
 * at the door.
 */
async function scannerGrantIdentities(
  user: SessionUser
): Promise<Prisma.EventScannerAccessWhereInput[]> {
  const identities: Prisma.EventScannerAccessWhereInput[] = [{ userId: user.id }];
  if (await hasVerifiedEmail(user.id)) {
    identities.push({ email: user.email.toLowerCase() });
  }
  return identities;
}

/**
 * Loads an event and asserts the caller owns it (admins bypass ownership).
 * Every organizer mutation goes through this so one organizer can never see
 * or edit another organizer's events.
 */
export async function requireEventOwnership(eventId: string, user: SessionUser) {
  const event = await prisma.event.findUnique({ where: { id: eventId } });
  if (!event) throw new ApiError(404, 'Event not found.');
  if (!isAdmin(user) && event.organizerId !== user.id) {
    throw new ApiError(403, 'You do not have access to this event.');
  }
  return event;
}

export type ScanAccessInput = {
  role: SessionUser['role'];
  userId: string;
  eventOrganizerId: string;
  // ACTIVE or INVITED scanner-access grant matched by userId or email.
  grantStatus: 'INVITED' | 'ACTIVE' | 'REVOKED' | null;
};

/**
 * Pure scanner-permission decision: admins, the event's organizer, and staff
 * with a non-revoked email grant may scan. Kept pure for unit testing.
 */
export function hasScanPermission(input: ScanAccessInput): boolean {
  if (input.role === 'admin') return true;
  if (input.userId === input.eventOrganizerId) return true;
  return input.grantStatus === 'INVITED' || input.grantStatus === 'ACTIVE';
}

/**
 * Server-side scanner access check. Also links INVITED email grants to the
 * user account on first use (the grant may have been created before the
 * staff member registered).
 */
export async function canScanEvent(
  user: SessionUser,
  eventId: string
): Promise<{ allowed: boolean; eventOrganizerId: string | null }> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { organizerId: true },
  });
  if (!event) return { allowed: false, eventOrganizerId: null };

  const grant =
    user.role === 'admin' || event.organizerId === user.id
      ? null
      : await prisma.eventScannerAccess.findFirst({
          where: {
            eventId,
            status: { in: ['INVITED', 'ACTIVE'] },
            OR: await scannerGrantIdentities(user),
          },
        });

  const allowed = hasScanPermission({
    role: user.role,
    userId: user.id,
    eventOrganizerId: event.organizerId,
    grantStatus: grant ? grant.status : null,
  });

  if (grant && (grant.status === 'INVITED' || grant.userId !== user.id)) {
    await prisma.eventScannerAccess.update({
      where: { id: grant.id },
      data: { status: 'ACTIVE', userId: user.id },
    });
  }

  return { allowed, eventOrganizerId: event.organizerId };
}

/**
 * One event, resolved for a scanner that already knows which door it stands
 * at (the organizer console links straight into it with the event in hand).
 *
 * Deliberately not `scannableEvents(...).find(...)`: that list feeds the
 * picker, so it carries published events only, and an organizer opening the
 * scanner for an event still in moderation would silently land back on the
 * picker showing a different event. Check-in never depended on publication —
 * `performScan` authorizes on the grant alone — so neither does this.
 */
export async function scannableEvent(user: SessionUser, eventId: string) {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      startsAt: true,
      isFree: true,
      coverImage: true,
      status: true,
    },
  });
  if (!event) return null;

  const { allowed } = await canScanEvent(user, event.id);
  return allowed ? event : null;
}

/** Events the user is allowed to scan (for the scanner event picker). */
export async function scannableEvents(user: SessionUser) {
  const where: Prisma.EventWhereInput =
    user.role === 'admin'
      ? {}
      : {
          OR: [
            { organizerId: user.id },
            {
              scannerAccesses: {
                some: {
                  status: { in: ['INVITED', 'ACTIVE'] },
                  OR: await scannerGrantIdentities(user),
                },
              },
            },
          ],
        };

  return prisma.event.findMany({
    where: { ...where, status: 'PUBLISHED', isPublished: true },
    select: {
      id: true,
      title: true,
      startsAt: true,
      isFree: true,
      coverImage: true,
      status: true,
    },
    orderBy: { startsAt: 'desc' },
    take: 100,
  });
}
