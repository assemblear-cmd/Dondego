import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireAdmin } from '@/lib/authz';
import { revalidateListings } from '@/lib/data/cache';

// Clears an admin-scheduled placement off its tile. Cancelling rather than
// deleting keeps the record; CANCELLED is not a blocking status, so the slot
// is bookable again straight away.

export async function DELETE(_req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  try {
    await requireAdmin();

    const placement = await prisma.homepageTilePlacement.findUnique({
      where: { id: params.id },
      select: { id: true, status: true, orderItem: { select: { id: true } } },
    });
    if (!placement) throw new ApiError(404, 'Placement not found.');

    // A placement someone paid for is money, not scheduling: it is unbooked by
    // rejecting its order item below on this page, which is the path that also
    // rolls the order status up.
    if (placement.orderItem) {
      throw new ApiError(
        400,
        'This placement was paid for. Reject it under "Promotion orders" instead.'
      );
    }
    if (['CANCELLED', 'REJECTED', 'EXPIRED'].includes(placement.status)) {
      return NextResponse.json({ ok: true });
    }

    await prisma.homepageTilePlacement.update({
      where: { id: placement.id },
      data: { status: 'CANCELLED' },
    });

    // The tile is free again, so the mosaic has to stop showing what was on it.
    revalidateListings();

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
