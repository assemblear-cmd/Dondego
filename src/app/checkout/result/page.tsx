import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { formatMoney } from '@/lib/money';
import { Card, Container, LinkButton } from '@/components/ui';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';
import { generalStatusLabel } from '@/lib/event-status';

export const dynamic = 'force-dynamic';

// Landing page for Stripe success/cancel redirects and free-order
// confirmations. The redirect never decides payment status — we show what the
// webhook has (or hasn't yet) confirmed in the DB.
export default async function CheckoutResultPage({
  searchParams,
}: {
  searchParams: { order?: string; outcome?: string };
}) {
  const locale = getLocale();
  const t = getDictionary(locale).checkout;
  const orderId = searchParams.order;
  if (!orderId) notFound();

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      event: { select: { id: true, title: true } },
      _count: { select: { tickets: true } },
    },
  });
  if (!order) notFound();

  const isPaid = order.status === 'PAID' || order.status === 'paid';
  const isPending = order.status === 'PENDING';
  const cancelled = searchParams.outcome === 'cancelled';

  return (
    <Container className="max-w-xl py-16">
      <Card className="space-y-4 p-8 text-center">
        {isPaid ? (
          <>
            <h1 className="text-2xl font-bold text-ink">{t.confirmedTitle}</h1>
            <p className="text-body">
              {fill(order._count.tickets === 1 ? t.confirmedBodyOne : t.confirmedBodyMany, {
                count: order._count.tickets,
                title: order.event.title,
                amount: formatMoney(order.totalCents, order.currency),
              })}
            </p>
            <LinkButton href="/account/tickets" variant="primary">
              {t.viewTickets}
            </LinkButton>
          </>
        ) : cancelled ? (
          <>
            <h1 className="text-2xl font-bold text-ink">{t.cancelledTitle}</h1>
            <p className="text-body">{t.cancelledBody}</p>
            <LinkButton href={`/events/${order.event.id}`} variant="primary">
              {t.backToEvent}
            </LinkButton>
          </>
        ) : isPending ? (
          <>
            <h1 className="text-2xl font-bold text-ink">{t.pendingTitle}</h1>
            <p className="text-body">
              {t.pendingBodyBefore}{' '}
              <Link href={`/checkout/result?order=${order.id}&outcome=success`} className="font-semibold text-coral">
                {t.pendingRefresh}
              </Link>{' '}
              {t.pendingBodyAfter}
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-ink">
              {fill(t.otherTitle, {
                status: (
                  generalStatusLabel(order.status.toUpperCase(), locale) ?? order.status
                ).toLowerCase(),
              })}
            </h1>
            <p className="text-body">{t.otherBody}</p>
            <LinkButton href={`/events/${order.event.id}`} variant="primary">
              {t.backToEvent}
            </LinkButton>
          </>
        )}
      </Card>
    </Container>
  );
}
