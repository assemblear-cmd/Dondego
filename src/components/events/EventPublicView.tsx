import Link from 'next/link';
import type { Event, TicketType } from '@prisma/client';
import {
  Badge,
  Card,
  Container,
  CoverPlaceholder,
  LinkButton,
  TitlePoster,
  VerifiedBadge,
} from '@/components/ui';
import { TicketPurchase } from '@/components/events/TicketPurchase';
// Deferred behind a client boundary so the `qrcode` library it pulls in stays
// out of this page's bundle — see the file for why the boundary is needed.
import { OrganizerTicketGenerator } from '@/components/events/OrganizerTicketGeneratorLazy';
// `Event.category` is written by the organizer form from the taxonomy in
// lib/taxonomy.ts, so it has to be read back with the taxonomy's own
// dictionary. It used to be read with the unrelated Eventbrite set in
// lib/categories.ts, whose slugs do not overlap with it at all — so every
// native event printed a raw "obra-de-teatro" under a generic ticket glyph.
import { eventCategoryEmoji, toEventCategory } from '@/lib/event-categories';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { eventLocationLine } from '@/lib/event-display';
import { formatDateTime } from '@/lib/format';
import { getDictionary, type Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';
import { fill } from '@/i18n/fill';

// The public event page, drawn once and used twice: /events/[id] serves it to
// visitors, and /events/[id]/preview hands the same markup to the organizer so
// they can see the page an outsider will get before anything is published.

export type PublicEventData = Pick<
  Event,
  | 'id'
  | 'title'
  | 'description'
  | 'category'
  | 'venue'
  | 'city'
  | 'address'
  | 'startsAt'
  | 'endsAt'
  | 'coverImage'
  | 'rules'
> & {
  organizer: { id: string; name: string };
  organization: { name: string; slug: string; verificationStatus: string } | null;
  ticketTypes: TicketType[];
};

export type PublicEventViewer = {
  id: string;
  name: string;
  email: string;
  /** Whether the account confirmed its email — what free tickets require. */
  emailVerified?: boolean;
} | null;

export function EventPublicView({
  event,
  viewer,
  locale,
  preview = false,
}: {
  event: PublicEventData;
  /** The signed-in visitor, or null for a guest. */
  viewer: PublicEventViewer;
  locale: Locale;
  /**
   * Renders the page the way an outsider gets it: no owner shortcuts, no
   * prefilled buyer details, and a ticket widget that cannot be operated.
   */
  preview?: boolean;
}) {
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

  const t = getDictionary(locale).eventDetail;
  // In preview the organizer is watching over a stranger's shoulder, so the
  // owner branch is off and the buyer form starts empty like a guest's.
  const isOwner = !preview && viewer?.id === organizer.id;
  const audience = preview ? null : viewer;

  return (
    <main className="min-h-screen bg-surface pb-16">
      {/* Cover banner */}
      <div className="relative w-full aspect-[21/9] overflow-hidden">
        {coverImage ? (
          <CoverPlaceholder seed={id} glyph={eventCategoryEmoji(category)} />
        ) : (
          // Published without artwork: the black title poster stands in.
          <TitlePoster title={title} />
        )}
        {coverImage && (
          // eslint-disable-next-line @next/next/no-img-element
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
                {eventCategoryLabel(locale, toEventCategory(category) ?? 'otros')}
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
                // A preview must look like the real widget without being able
                // to order anything — the checkout route turns an unpublished
                // event down anyway, and an error is a poor way to find out.
                <div className={preview ? 'pointer-events-none' : undefined}>
                  <TicketPurchase
                    eventId={id}
                    copy={getDictionary(locale).ticketWidget}
                    viewer={
                      audience
                        ? { name: audience.name, email: audience.email, emailVerified: audience.emailVerified === true }
                        : null
                    }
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
                </div>
              )}
            </Card>
            {preview && <p className="text-xs text-muted">{t.previewTicketsInactive}</p>}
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
