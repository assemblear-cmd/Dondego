import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { hasVerifiedEmail } from '@/lib/authz';
import { EventPublicView } from '@/components/events/EventPublicView';
import type { Locale } from '@/i18n/config';
import { localeAlternates } from '@/lib/seo';
import { breadcrumbJsonLd, nativeEventJsonLd } from '@/lib/structured-data';
import { listingBreadcrumbs } from '@/lib/landing-copy';
import { JsonLd } from '@/components/seo/JsonLd';

export const dynamic = 'force-dynamic';

interface EventPageProps {
  params: Promise<{ id: string; locale: Locale }>;
}

export async function generateMetadata(props: EventPageProps): Promise<Metadata> {
  const params = await props.params;
  const event = await prisma.event.findUnique({
    where: { id: params.id },
    select: { title: true, status: true, isPublished: true, shortDescription: true },
  });
  if (!event || event.status !== 'PUBLISHED' || !event.isPublished) return { title: 'Event' };
  return {
    title: event.title,
    description: event.shortDescription?.trim() || undefined,
    alternates: localeAlternates(`/events/${params.id}`, params.locale),
  };
}

export default async function EventPage(props: EventPageProps) {
  const params = await props.params;
  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: {
      ticketTypes: true,
      organizer: { select: { id: true, name: true } },
      // Published under an organization page: the event is presented as that
      // organization's, badge included, instead of a personal account.
      organization: { select: { name: true, slug: true, verificationStatus: true } },
    },
  });

  if (!event || event.status !== 'PUBLISHED' || !event.isPublished) notFound();

  // Free tickets are rationed by DondeGO account and need a confirmed email, so
  // the widget needs to know who is signed in (and can prefill their details).
  const sessionUser = await getCurrentUser();
  const viewer = sessionUser
    ? { ...sessionUser, emailVerified: await hasVerifiedEmail(sessionUser.id) }
    : null;
  // From the path, not the cookie: /en/events/<id> has to be in English for a
  // reader — or a crawler — arriving with no cookie at all.
  const locale = params.locale;

  return (
    <>
      <JsonLd data={nativeEventJsonLd(event)} />
      <JsonLd
        data={breadcrumbJsonLd(
          listingBreadcrumbs(locale, [event.category], {
            name: event.title,
            path: `/events/${event.id}`,
          })
        )}
      />
      <EventPublicView event={event} viewer={viewer} locale={locale} />
    </>
  );
}
