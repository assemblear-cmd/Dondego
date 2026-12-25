import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { Container } from '@/components/ui';
import { EventPublicView } from '@/components/events/EventPublicView';
import { eventStatusLabel } from '@/lib/event-status';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

// "See draft": the organizer's own view of the page an outsider will get.
// It draws the real public page — same component as /events/[id] — with a bar
// on top saying whose page this is and what state it is in, so a draft can be
// checked before it ever goes to moderation.

interface PreviewPageProps {
  params: Promise<{ id: string }>;
}

export function generateMetadata(): Metadata {
  // An unpublished page must never end up in a search index.
  return { title: 'Preview', robots: { index: false, follow: false } };
}

export default async function EventPreviewPage(props: PreviewPageProps) {
  const params = await props.params;
  const viewer = await getCurrentUser();
  if (!viewer) {
    redirect(`/login?redirect=${encodeURIComponent(`/events/${params.id}/preview`)}`);
  }

  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: {
      ticketTypes: true,
      organizer: { select: { id: true, name: true } },
      organization: { select: { name: true, slug: true, verificationStatus: true } },
    },
  });

  // Anyone but the organizer (or an admin) gets the same answer as for an
  // event that does not exist — a preview URL must not confirm a draft.
  if (!event || (!isAdmin(viewer) && event.organizerId !== viewer.id)) notFound();

  const locale = await getLocale();
  const t = getDictionary(locale).eventDetail;
  const live = event.status === 'PUBLISHED' && event.isPublished;

  return (
    <>
      <div className="border-b border-coral/30 bg-coral/5 py-3">
        <Container className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink">
              {t.previewTitle}
              <span className="ml-2 font-semibold text-muted">
                {eventStatusLabel(event.status, locale) ?? event.status}
              </span>
            </p>
            <p className="mt-0.5 text-sm text-body">{live ? t.previewNoteLive : t.previewNote}</p>
          </div>
          <Link
            href={`/organizer/events/${event.id}`}
            className="shrink-0 rounded-full border border-coral px-4 py-1.5 text-sm font-semibold text-coral no-underline transition hover:bg-coral hover:text-white"
          >
            {t.previewBack}
          </Link>
        </Container>
      </div>
      <EventPublicView event={event} viewer={viewer} locale={locale} preview />
    </>
  );
}
