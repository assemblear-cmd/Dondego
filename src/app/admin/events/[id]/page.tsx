import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { eventFinance } from '@/lib/finance/ledger';
import { formatMoney, formatPriceLabel } from '@/lib/money';
import { formatDateTime } from '@/lib/format';
import { Card, TitlePoster } from '@/components/ui';
import { StatusBadge } from '@/components/organizer/StatusBadge';
import { ModerationActions } from '@/components/admin/ModerationActions';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function AdminEventDetailPage({ params }: { params: { id: string } }) {
  const locale = getLocale();
  const dict = getDictionary(locale).admin;
  const t = dict.eventDetail;

  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: {
      organizer: { select: { name: true, email: true } },
      ticketTypes: true,
      moderationLogs: {
        include: { actor: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });
  if (!event) notFound();

  const finance = await eventFinance(event.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-ink">{event.title}</h1>
        <StatusBadge status={event.status} locale={locale} />
      </div>

      <Card className="flex flex-col gap-4 p-5 text-sm sm:flex-row">
        {/* The artwork is half of what a moderator approves, so it sits next to
            the facts instead of below them. TitlePoster stays underneath as the
            fallback for a missing or broken image URL. */}
        <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded bg-neutral-900 sm:w-56">
          <TitlePoster title={event.title} />
          {event.coverImage && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              alt={fill(t.posterAlt, { title: event.title })}
              src={event.coverImage}
              className="absolute inset-0 z-10 h-full w-full object-cover"
            />
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-body">
            <span className="font-semibold text-ink">{t.when}</span>{' '}
            {formatDateTime(event.startsAt, locale)} → {formatDateTime(event.endsAt, locale)}
          </p>
          <p className="text-body">
            <span className="font-semibold text-ink">{t.where}</span> {event.venue}, {event.address},{' '}
            {event.city}
          </p>
          <p className="text-body">
            <span className="font-semibold text-ink">{t.type}</span>{' '}
            {event.isFree ? t.free : t.paid}
          </p>
          <p className="text-body">
            <span className="font-semibold text-ink">{t.organizer}</span> {event.organizer.name} (
            {event.organizer.email})
          </p>
          <p className="text-body">
            <span className="font-semibold text-ink">{t.contact}</span>{' '}
            {event.contactName ?? '—'} · {event.contactEmail ?? '—'} · {event.contactPhone ?? '—'}
          </p>
          <p className="whitespace-pre-line text-body">
            <span className="font-semibold text-ink">{t.description}</span> {event.description}
          </p>
          {event.moderationNotes && (
            <p className="text-body">
              <span className="font-semibold text-ink">{t.moderationNotes}</span>{' '}
              {event.moderationNotes}
            </p>
          )}
        </div>
      </Card>

      <section>
        <h2 className="mb-3 text-lg font-bold text-ink">{t.moderationTitle}</h2>
        <ModerationActions eventId={event.id} status={event.status} copy={dict.moderation} />
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{finance.soldTickets}</p>
          <p className="text-xs text-muted">{t.sold}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{finance.checkedInTickets}</p>
          <p className="text-xs text-muted">{t.checkedIn}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(finance.grossClp)}</p>
          <p className="text-xs text-muted">{t.gross}</p>
        </Card>
        <Card className="p-4">
          <p className="text-lg font-bold text-ink">{formatMoney(finance.commissionClp)}</p>
          <p className="text-xs text-muted">{t.commission}</p>
        </Card>
      </div>

      {event.ticketTypes.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold text-ink">{t.ticketTypes}</h2>
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {event.ticketTypes.map((tt) => (
              <div key={tt.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span className="text-body">
                  {tt.name} · {formatPriceLabel(tt.priceCents, tt.currency)} · {tt.sold}/{tt.quantity}
                </span>
                <StatusBadge status={tt.status} locale={locale} kind="general" />
              </div>
            ))}
          </Card>
        </section>
      )}

      {event.moderationLogs.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold text-ink">{t.historyTitle}</h2>
          <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
            {event.moderationLogs.map((log) => (
              <div key={log.id} className="p-3 text-sm">
                <p className="font-semibold text-ink">
                  {log.action}{' '}
                  <span className="font-normal text-muted">
                    {fill(t.byActor, { email: log.actor.email })}
                  </span>
                </p>
                <p className="text-xs text-muted">{formatDateTime(log.createdAt, locale)}</p>
                {log.notes && <p className="mt-1 text-body">{log.notes}</p>}
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
