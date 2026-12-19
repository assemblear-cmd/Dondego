import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireOrganizer, requireEventOwnership } from '@/lib/authz';
import { scannerGrantSchema } from '@/lib/organizer/validation';

// Grants event-level scanner access by email. If the email has no account
// yet — or has one that never confirmed the address — the grant stays INVITED
// and is linked to the user on first scan.

export async function POST(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const user = await requireOrganizer();
    const event = await requireEventOwnership(params.id, user);

    const parsed = scannerGrantSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Enter a valid email.');
    const email = parsed.data.email.toLowerCase();

    // The grant is addressed to an email, and only an account that has proven
    // it controls that email may be bound to it. Registration asks for no such
    // proof, so binding to whichever account carries the address would hand
    // the door to anyone who registered a staff member's email before they
    // did. An unproven account leaves the grant INVITED: canScanEvent links it
    // on first use, and it only does that for a verified address.
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, emailVerifiedAt: true },
    });
    const staff = existingUser?.emailVerifiedAt ? existingUser : null;

    const grant = await prisma.eventScannerAccess.upsert({
      where: { eventId_email: { eventId: event.id, email } },
      create: {
        eventId: event.id,
        email,
        userId: staff?.id ?? null,
        status: staff ? 'ACTIVE' : 'INVITED',
        createdById: user.id,
      },
      update: {
        status: staff ? 'ACTIVE' : 'INVITED',
        userId: staff?.id ?? null,
        createdById: user.id,
        revokedAt: null,
      },
    });

    return NextResponse.json({ grant: { id: grant.id, status: grant.status } }, { status: 201 });
  } catch (error) {
    return errorHandler(error);
  }
}
