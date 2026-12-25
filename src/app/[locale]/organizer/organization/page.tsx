import Link from 'next/link';
import type { Metadata } from 'next';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Card } from '@/components/ui';
import { OrganizationForm } from '@/components/organizer/OrganizationForm';
import { OrganizationVerification } from '@/components/organizer/OrganizationVerification';
import { formatDate } from '@/lib/format';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

// "My organization": the page an organizer publishes under, and the blue-check
// application that sits behind the outline of the badge next to its avatar.

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getOrganizerCopy(await getLocale()).organization.metaTitle };
}

export default async function OrganizerOrganizationPage() {
  // The layout already redirected anonymous visitors to /login.
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale).organization;

  const organization = await prisma.organization.findUnique({
    where: { ownerId: user.id },
    include: {
      verificationRequests: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: {
          id: true,
          status: true,
          adminNotes: true,
          documentName: true,
          createdAt: true,
        },
      },
    },
  });

  if (!organization) {
    return (
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-ink">{t.createTitle}</h1>
          <p className="mt-2 text-body">{t.createIntro}</p>
        </div>
        <Card className="p-5 sm:p-6">
          <OrganizationForm initial={null} locale={locale} />
        </Card>
      </div>
    );
  }

  const latest = organization.verificationRequests[0] ?? null;

  return (
    <div className="max-w-2xl space-y-6">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          {organization.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={organization.logoUrl}
              alt=""
              className="h-12 w-12 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span
              aria-hidden
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-coral/10 text-lg font-bold text-coral"
            >
              {organization.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <h1 className="min-w-0 truncate text-2xl font-extrabold text-ink">{organization.name}</h1>
          {/* The badge — and its hollow outline, which opens the application —
              sits to the right of the avatar and name. */}
          <OrganizationVerification
            status={organization.verificationStatus}
            latest={
              latest
                ? {
                    id: latest.id,
                    status: latest.status,
                    adminNotes: latest.adminNotes,
                    documentName: latest.documentName,
                    submittedOn: formatDate(latest.createdAt, locale),
                  }
                : null
            }
            locale={locale}
            defaults={{ fullName: user.name, contactEmail: user.email }}
          />
        </div>

        <p className="text-body">{t.intro}</p>
        <p className="text-sm text-muted">{t.publishingAs(organization.name)}</p>

        <Link
          href={`/organizations/${organization.slug}`}
          className="inline-block text-sm font-semibold text-coral no-underline hover:underline"
        >
          {t.publicPage} →
        </Link>
      </div>

      <Card className="p-5 sm:p-6">
        <OrganizationForm
          initial={{
            name: organization.name,
            description: organization.description ?? '',
            city: organization.city ?? '',
            website: organization.website ?? '',
            contactEmail: organization.contactEmail ?? '',
            contactPhone: organization.contactPhone ?? '',
            logoUrl: organization.logoUrl ?? '',
            coverImage: organization.coverImage ?? '',
          }}
          locale={locale}
        />
      </Card>
    </div>
  );
}
