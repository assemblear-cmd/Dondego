import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireUser } from '@/lib/authz';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';
import { canSubmitVerification } from '@/lib/organizations/verification';
import { verificationRequestSchema } from '@/lib/organizations/validation';
import { sanitizeDocumentName } from '@/lib/organizations/documents';

// Applying for the blue check. The organization is always the caller's own —
// looked up by ownerId, never taken from the body — so nobody can file an
// application against someone else's page.

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();

    const limit = await consumeRateLimit('org_verification_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);

    const parsed = verificationRequestSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }
    const data = parsed.data;

    const organization = await prisma.organization.findUnique({
      where: { ownerId: user.id },
      select: { id: true, verificationStatus: true },
    });
    if (!organization) throw new ApiError(404, 'Create your organization page first.');

    if (!canSubmitVerification(organization.verificationStatus)) {
      throw new ApiError(
        400,
        organization.verificationStatus === 'VERIFIED'
          ? 'This organization is already verified.'
          : 'Your application is already under review.'
      );
    }

    await prisma.$transaction(async (tx) => {
      // Second guard, inside the transaction: two tabs submitting together both
      // pass the status check above, and a duplicate row would make the admin
      // queue ambiguous.
      const open = await tx.organizationVerificationRequest.findFirst({
        where: { organizationId: organization.id, status: 'PENDING' },
        select: { id: true },
      });
      if (open) throw new ApiError(409, 'Your application is already under review.');

      await tx.organizationVerificationRequest.create({
        data: {
          organizationId: organization.id,
          fullName: data.fullName,
          message: data.message,
          contactEmail: data.contactEmail,
          contactPhone: data.contactPhone?.trim() || null,
          documentPath: data.documentPath?.trim() || null,
          // The name is echoed into a Content-Disposition header on download,
          // and it arrives from the browser — so it is reduced to the same
          // safe characters the upload route would have produced.
          documentName: data.documentName?.trim()
            ? sanitizeDocumentName(data.documentName.trim())
            : null,
          documentType: data.documentType?.trim() || null,
          submittedById: user.id,
        },
      });

      await tx.organization.update({
        where: { id: organization.id },
        data: { verificationStatus: 'PENDING' },
      });
    });

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return errorHandler(error);
  }
}
