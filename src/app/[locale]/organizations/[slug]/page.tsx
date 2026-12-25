import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { Card, Container } from '@/components/ui';
import { VerifiedBadge } from '@/components/ui/VerifiedBadge';
import { EventGrid } from '@/components/events/EventGrid';
import { getOrganizerCopy } from '@/i18n/organizer';
import type { Locale } from '@/i18n/config';
import { localeAlternates } from '@/lib/seo';

// The public organization page: who they are, and everything they have
// published. Only a VERIFIED page shows the blue check — an application that is
// merely pending must never look like an approved one to the public.

// Rendered once per language and served from the edge: the locale comes from
// the path segment, so nothing here reads a cookie.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

interface OrganizationPageProps {
  params: Promise<{ slug: string; locale: Locale }>;
}

export async function generateMetadata(props: OrganizationPageProps): Promise<Metadata> {
  const params = await props.params;
  const organization = await prisma.organization.findUnique({
    where: { slug: params.slug },
    select: { name: true, description: true },
  });
  if (!organization) return { title: 'Organization' };
  return {
    title: organization.name,
    description: organization.description ?? undefined,
    alternates: localeAlternates(`/organizations/${params.slug}`, params.locale),
  };
}

export default async function OrganizationPage(props: OrganizationPageProps) {
  const params = await props.params;
  const locale = params.locale;
  const t = getOrganizerCopy(locale).organization;

  const organization = await prisma.organization.findUnique({
    where: { slug: params.slug },
    include: {
      events: {
        where: { status: 'PUBLISHED', isPublished: true },
        include: { ticketTypes: true },
        orderBy: { startsAt: 'asc' },
        take: 60,
      },
    },
  });

  if (!organization) notFound();

  const verified = organization.verificationStatus === 'VERIFIED';

  return (
    <main className="min-h-screen bg-surface pb-16">
      {organization.coverImage && (
        <div className="relative aspect-[21/9] w-full overflow-hidden bg-neutral-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={organization.coverImage}
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
          />
        </div>
      )}

      <Container className="mt-8 space-y-8">
        <div className="flex items-start gap-4">
          {organization.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={organization.logoUrl}
              alt=""
              className="h-16 w-16 shrink-0 rounded-full object-cover"
            />
          ) : (
            <span
              aria-hidden
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-coral/10 text-2xl font-bold text-coral"
            >
              {organization.name.slice(0, 1).toUpperCase()}
            </span>
          )}

          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <h1 className="min-w-0 text-3xl font-extrabold leading-tight text-ink">
                {organization.name}
              </h1>
              {verified && <VerifiedBadge state="verified" title={t.badgeVerified} size={24} />}
            </div>

            {organization.description && (
              <p className="whitespace-pre-line text-body">{organization.description}</p>
            )}

            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
              {organization.city && <span>📍 {organization.city}</span>}
              {organization.website && (
                <a
                  href={organization.website}
                  target="_blank"
                  // The link is organizer-supplied: no referrer, no opener, and
                  // no ranking signal passed on to it.
                  rel="noopener noreferrer nofollow"
                  className="font-semibold text-coral no-underline hover:underline"
                >
                  {organization.website}
                </a>
              )}
              {organization.contactEmail && (
                <a
                  href={`mailto:${organization.contactEmail}`}
                  className="font-semibold text-coral no-underline hover:underline"
                >
                  {organization.contactEmail}
                </a>
              )}
            </div>
          </div>
        </div>

        <section className="space-y-4">
          <h2 className="text-lg font-bold text-ink">{t.upcomingEvents}</h2>
          {organization.events.length === 0 ? (
            <Card className="p-8 text-center text-muted">{t.noEvents}</Card>
          ) : (
            <EventGrid locale={locale} events={organization.events} />
          )}
        </section>
      </Container>
    </main>
  );
}
