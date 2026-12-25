import { NextRequest, NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireUser } from '@/lib/authz';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';
import { resolveOrganizationSlug } from '@/lib/organizations/slug';
import {
  organizationProfileSchema,
  organizationUpdateSchema,
} from '@/lib/organizations/validation';

// The caller's own organization page. Every handler here scopes by
// `ownerId: user.id`, never by an id from the request body, so one organizer
// can never read or edit another's page.

const OWN_ORGANIZATION_FIELDS = {
  id: true,
  slug: true,
  name: true,
  description: true,
  city: true,
  website: true,
  contactEmail: true,
  contactPhone: true,
  logoUrl: true,
  coverImage: true,
  verificationStatus: true,
  verifiedAt: true,
} satisfies Prisma.OrganizationSelect;

// Empty strings arrive from untouched form fields; they mean "no value", which
// the column stores as NULL rather than ''.
function nullable(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  return value.trim() === '' ? null : value.trim();
}

export async function GET() {
  try {
    const user = await requireUser();
    const organization = await prisma.organization.findUnique({
      where: { ownerId: user.id },
      select: OWN_ORGANIZATION_FIELDS,
    });
    return NextResponse.json({ organization });
  } catch (error) {
    return errorHandler(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser();

    const limit = await consumeRateLimit('org_write_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);

    const parsed = organizationProfileSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }
    const data = parsed.data;

    const existing = await prisma.organization.findUnique({
      where: { ownerId: user.id },
      select: { id: true },
    });
    if (existing) {
      throw new ApiError(409, 'You already have an organization page.');
    }

    const slug = await resolveOrganizationSlug(data.name, async (candidate) => {
      const hit = await prisma.organization.findUnique({
        where: { slug: candidate },
        select: { id: true },
      });
      return hit !== null;
    });

    const organization = await prisma.organization.create({
      data: {
        slug,
        name: data.name,
        description: nullable(data.description) ?? null,
        city: nullable(data.city) ?? null,
        website: nullable(data.website) ?? null,
        contactEmail: nullable(data.contactEmail) ?? null,
        contactPhone: nullable(data.contactPhone) ?? null,
        logoUrl: nullable(data.logoUrl) ?? null,
        coverImage: nullable(data.coverImage) ?? null,
        ownerId: user.id,
      },
      select: OWN_ORGANIZATION_FIELDS,
    });

    return NextResponse.json({ organization }, { status: 201 });
  } catch (error) {
    // Two tabs submitting at once, or two organizations racing for the same
    // slug: the unique index is the real arbiter, and the loser gets the same
    // message it would have got from the pre-check.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return errorHandler(new ApiError(409, 'That organization page already exists.'));
    }
    return errorHandler(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser();

    const limit = await consumeRateLimit('org_write_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);

    const parsed = organizationUpdateSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      throw new ApiError(400, parsed.error.issues[0]?.message ?? 'Validation error.');
    }
    const data = parsed.data;

    const existing = await prisma.organization.findUnique({
      where: { ownerId: user.id },
      select: { id: true },
    });
    if (!existing) throw new ApiError(404, 'Create your organization page first.');

    // The slug is deliberately not recomputed when a page is renamed: links
    // people already shared keep working, which matters more than a tidy URL.
    const organization = await prisma.organization.update({
      where: { id: existing.id },
      data: {
        name: data.name?.trim() || undefined,
        description: nullable(data.description),
        city: nullable(data.city),
        website: nullable(data.website),
        contactEmail: nullable(data.contactEmail),
        contactPhone: nullable(data.contactPhone),
        logoUrl: nullable(data.logoUrl),
        coverImage: nullable(data.coverImage),
      },
      select: OWN_ORGANIZATION_FIELDS,
    });

    return NextResponse.json({ organization });
  } catch (error) {
    return errorHandler(error);
  }
}
