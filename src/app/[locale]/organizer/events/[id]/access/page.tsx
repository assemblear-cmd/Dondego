import { notFound } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { isAdmin } from '@/lib/authz';
import { AccessManager } from '@/components/organizer/AccessManager';
import { EventConsoleHeader } from '@/components/organizer/EventConsoleHeader';
import { getLocale } from '@/i18n/getLocale';
import { getOrganizerCopy } from '@/i18n/organizer';

export const dynamic = 'force-dynamic';

export default async function OrganizerAccessPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = (await getCurrentUser())!;
  const locale = await getLocale();
  const t = getOrganizerCopy(locale);

  const event = await prisma.event.findUnique({
    where: { id: params.id },
    include: { scannerAccesses: { orderBy: { createdAt: 'desc' } } },
  });
  if (!event || (!isAdmin(user) && event.organizerId !== user.id)) notFound();

  return (
    <div className="space-y-4">
      <EventConsoleHeader
        eventId={event.id}
        title={event.title}
        isFree={event.isFree}
        active="access"
        locale={locale}
      />
      <p className="text-sm text-muted">{t.access.intro}</p>

      <AccessManager
        eventId={event.id}
        locale={locale}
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
