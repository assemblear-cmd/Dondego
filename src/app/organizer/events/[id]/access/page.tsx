import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { AccessManager } from '@/components/organizer/AccessManager';
import { getDictionary } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getLocale } from '@/i18n/getLocale';

export const dynamic = 'force-dynamic';

export default async function OrganizerAccessPage({ params }: { params: { id: string } }) {
  const user = (await getCurrentUser())!;
  const locale = getLocale();
  const t = getDictionary(locale).organizer.access;

  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: { scannerAccesses: { orderBy: { createdAt: 'desc' } } },
  });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">{fill(t.title, { title: event.title })}</h1>
      <p className="text-sm text-muted">{t.intro}</p>

      <AccessManager
        eventId={event.id}
        locale={locale}
        copy={t}
        grants={event.scannerAccesses.map((grant) => ({
          id: grant.id,
          email: grant.email,
          status: grant.status,
          createdAt: grant.createdAt.toISOString(),
        }))}
      />
    </div>
  );
}
