import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { verificationDecisionSchema } from '@/lib/organizations/validation';
import { statusAfterDecision } from '@/lib/organizations/verification';

// Admin decision on a blue-check application: approve grants the badge, reject
// sends it back with notes. Both write the request row and the organization's
// denormalized status in one transaction, so a page can never end up VERIFIED
// with no approved application behind it.

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    const admin = await requireAdmin();

    const parsed = verificationDecisionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, 'Invalid action.');
    const { action, notes } = parsed.data;

    await prisma.$transaction(async (tx) => {
      const request = await tx.organizationVerificationRequest.findUnique({
        where: { id: params.id },
        select: { id: true, status: true, organizationId: true },
      });
      if (!request) throw new ApiError(404, 'Verification request not found.');
      if (request.status !== 'PENDING') {
        throw new ApiError(400, `This application was already ${request.status.toLowerCase()}.`);
      }

      const decidedAt = new Date();
      const organizationStatus = statusAfterDecision(action);

      await tx.organizationVerificationRequest.update({
        where: { id: request.id },
        data: {
          status: action === 'approve' ? 'APPROVED' : 'REJECTED',
          reviewedById: admin.id,
          reviewedAt: decidedAt,
          adminNotes: notes?.trim() || null,
        },
      });

      await tx.organization.update({
        where: { id: request.organizationId },
        data: {
          verificationStatus: organizationStatus,
          // Cleared on rejection, so a page that loses its badge does not keep
          // a "verified since" date.
          verifiedAt: organizationStatus === 'VERIFIED' ? decidedAt : null,
        },
      });
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
