import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import {
  Container,
  Badge,
  Card,
  CoverPlaceholder,
  LinkButton,
  TitlePoster,
  VerifiedBadge,
} from '@/components/ui';
import { TicketPurchase } from '@/components/events/TicketPurchase';
import { OrganizerTicketGenerator } from '@/components/events/OrganizerTicketGenerator';
import { categoryLabel, categoryEmoji } from '@/lib/categories';
import { eventLocationLine } from '@/lib/event-display';
import { formatDateTime } from '@/lib/format';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';
import { fill } from '@/i18n/fill';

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

  const {
    id,
    title,
    description,
    category,
    venue,
    city,
    address,
    startsAt,
    endsAt,
    coverImage,
    rules,
    organizer,
    organization,
    ticketTypes,
  } = event;

  const locale = getLocale();
  const t = getDictionary(locale).eventDetail;
  const isOwner = viewer?.id === organizer.id;

  return (
    <main className="min-h-screen bg-surface pb-16">
      {/* Cover banner */}
      <div className="relative w-full aspect-[21/9] overflow-hidden">
        {coverImage ? (
          <CoverPlaceholder seed={id} glyph={categoryEmoji(category)} />
        ) : (
          // Published without artwork: the black title poster stands in.
          <TitlePoster title={title} />
        )}
        {coverImage && (
          <img
            src={coverImage}
            alt={title}
            className="absolute inset-0 w-full h-full object-cover z-10"
          />
        )}
      </div>

      <Container className="mt-8">
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Event identity and metadata. Keeping description as a separate
              grid item puts owner actions/tickets before About on mobile. */}
          <div className="lg:col-span-2 flex flex-col gap-6">
            <div>
              <Badge tone="coral" className="mb-3">
                {categoryLabel(category, locale)}
              </Badge>
              <h1 className="text-3xl font-extrabold text-ink leading-tight">{title}</h1>
            </div>

            {/* Meta block */}
            <div className="flex flex-col gap-2 text-sm text-body">
              <div className="flex items-start gap-2">
                <span className="text-muted w-5 shrink-0">🗓</span>
                <span>
                  {formatDateTime(startsAt, locale)}
                  {endsAt ? ` → ${formatDateTime(endsAt, locale)}` : ''}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-muted w-5 shrink-0">📍</span>
                <span>{eventLocationLine({ venue, address, city })}</span>
              </div>
              {!isOwner &&
                (organization ? (
                  <div className="flex items-start gap-2">
                    <span className="text-muted w-5 shrink-0">👤</span>
                    <span className="flex items-center gap-1">
                      <Link
                        href={`/organizations/${organization.slug}`}
                        className="font-semibold text-coral no-underline hover:underline"
                      >
                        {fill(t.organizedBy, { name: organization.name })}
                      </Link>
                      {/* Only an approved page shows the check here — a pending
                          application must not read as verified in public. */}
                      {organization.verificationStatus === 'VERIFIED' && (
                        <VerifiedBadge
                          state="verified"
                          title={getOrganizerCopy(locale).organization.badgeVerified}
                          size={16}
                        />
                      )}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2">
                    <span className="text-muted w-5 shrink-0">👤</span>
                    <span>{fill(t.organizedBy, { name: organizer.name })}</span>
                  </div>
                ))}
            </div>

          </div>

          {/* RIGHT: ticket sidebar */}
          <div className="flex flex-col gap-4 self-start lg:col-start-3 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-24">
            {isOwner && (
              <LinkButton
                href={`/organizer/events/${id}`}
                variant="primary"
                size="lg"
                className="w-full rounded-full"
              >
                {t.enterOrganizer}
              </LinkButton>
            )}
            <Card className="p-5">
              <h2 className="text-lg font-bold text-ink mb-4">{t.tickets}</h2>
              {isOwner ? (
                <OrganizerTicketGenerator
                  eventId={id}
                  event={{
                    title,
                    location: eventLocationLine({ venue, address, city }),
                    dateTime: formatDateTime(startsAt, locale),
                  }}
                  copy={t}
                  ticketTypes={ticketTypes
                    .filter(
                      (tt) => ['ACTIVE', 'PAUSED'].includes(tt.status) && tt.quantity > tt.sold
                    )
                    .map((tt) => ({
                      id: tt.id,
                      name: tt.name,
                      remaining: tt.quantity - tt.sold,
                      priceCents: tt.priceCents,
                      currency: tt.currency,
                    }))}
                />
              ) : (
                <TicketPurchase
                  eventId={id}
                  copy={getDictionary(locale).ticketWidget}
                  viewer={viewer ? { name: viewer.name, email: viewer.email } : null}
                  ticketTypes={ticketTypes
                    .filter((tt) => tt.status === 'ACTIVE' || tt.status === 'SOLD_OUT')
                    .map((tt) => ({
                      id: tt.id,
                      name: tt.name,
                      description: tt.description,
                      priceCents: tt.priceCents,
                      currency: tt.currency,
                      remaining: tt.status === 'SOLD_OUT' ? 0 : tt.quantity - tt.sold,
                      perOrderLimit: tt.perOrderLimit,
                    }))}
                />
              )}
            </Card>
          </div>

          {/* Description — omitted entirely when the organizer published
              with just a name, rather than shown as an empty heading. */}
          <div className="flex flex-col gap-6 lg:col-span-2">
            {description.trim() && (
              <div>
                <h2 className="text-xl font-bold text-ink mb-3">{t.about}</h2>
                <p className="text-body whitespace-pre-line leading-relaxed">{description}</p>
              </div>
            )}

            {rules?.trim() && (
              <div>
                <h2 className="text-xl font-bold text-ink mb-3">{t.rules}</h2>
                <p className="text-body whitespace-pre-line leading-relaxed">{rules}</p>
              </div>
            )}
          </div>
        </div>
      </Container>
    </main>
  );
}
