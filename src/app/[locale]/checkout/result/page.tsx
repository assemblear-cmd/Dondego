import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { claimIdentity } from '@/lib/authz';
import { canViewOrderResult } from '@/lib/payments/order-access';
import { formatMoney } from '@/lib/money';
import { Card, Container, LinkButton } from '@/components/ui';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';

export const dynamic = 'force-dynamic';

// Landing page for Stripe success/cancel redirects and free-order
// confirmations. The redirect never decides payment status — we show what the
// webhook has (or hasn't yet) confirmed in the DB.
export default async function CheckoutResultPage(props: {
  searchParams: Promise<{ order?: string; outcome?: string; t?: string }>;
}) {
  const searchParams = await props.searchParams;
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

  // Knowing the order id is not the same as having bought it: the id is handed
  // to the buyer as a plain reference and rides through history and logs. The
  // caller either owns the order or arrived on the signed link checkout issued.
  // A stranger gets the same 404 as a made-up id, so this never confirms that
  // an order exists.
  const user = await getCurrentUser();
  const viewer = user ? await claimIdentity(user) : null;
  if (!canViewOrderResult(order, viewer, searchParams.t)) notFound();

  // Carried onto the "refresh" link below so a guest waiting on the webhook
  // does not lose the page by reloading it.
  const resultToken = searchParams.t ? `&t=${encodeURIComponent(searchParams.t)}` : '';

  const t = getDictionary(await getLocale()).checkout;
  const isPaid = order.status === 'PAID' || order.status === 'paid';
  const isPending = order.status === 'PENDING';
  const cancelled = searchParams.outcome === 'cancelled';
  // One translated sentence with {refresh} marking where the inline link sits,
  // so word order stays the translator's to decide.
  const [pendingBefore, pendingAfter] = t.pendingBody.split('{refresh}');

  return (
    <Container className="max-w-xl py-16">
      <Card className="space-y-4 p-8 text-center">
        {isPaid ? (
          <>
            <h1 className="text-2xl font-bold text-ink">{t.paidTitle}</h1>
            <p className="text-body">
              {fill(t.paidBody, {
                count: order._count.tickets,
                tickets: order._count.tickets === 1 ? t.ticketSingular : t.ticketPlural,
                event: order.event.title,
                total: formatMoney(order.totalCents, order.currency),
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
              {pendingBefore}
              <Link href={`/checkout/result?order=${order.id}&outcome=success${resultToken}`} className="font-semibold text-coral">
                {t.pendingRefresh}
              </Link>
              {pendingAfter}
            </p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold text-ink">
              {fill(t.inactiveTitle, { status: order.status.toLowerCase() })}
            </h1>
            <p className="text-body">{t.inactiveBody}</p>
            <LinkButton href={`/events/${order.event.id}`} variant="primary">
              {t.backToEvent}
            </LinkButton>
          </>
        )}
      </Card>
    </Container>
  );
}
