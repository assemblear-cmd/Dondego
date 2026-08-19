import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { EventPublicView } from '@/components/events/EventPublicView';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

interface EventPageProps {
  params: { id: string };
}

export async function generateMetadata({ params }: EventPageProps): Promise<Metadata> {
  const event = await prisma.event.findUnique({
    where: { id: params.id },
    select: { title: true, status: true, isPublished: true },
  });
  return { title: event?.status === 'PUBLISHED' && event.isPublished ? event.title : 'Event' };
}

export default async function EventPage({ params }: EventPageProps) {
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

  // Free tickets are rationed by DondeGO account, so the widget needs to know
  // whether anyone is signed in (and can prefill their details).
  const viewer = await getCurrentUser();

  return <EventPublicView event={event} viewer={viewer} locale={getLocale()} />;
}
