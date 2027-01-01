import { prisma } from '@/lib/prisma';
import { formatDateTime } from '@/lib/format';
import { Badge, Card, type BadgeTone } from '@/components/ui';
import { StoryPhoneConnect } from '@/components/admin/StoryPhoneConnect';
import { requireAdminPage } from '@/lib/admin/guard';

export const dynamic = 'force-dynamic';

const STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  waiting: { label: 'Waiting for the phone', tone: 'default' },
  shared: { label: 'Shared, to be checked', tone: 'success' },
  rehearsed: { label: 'Rehearsal passed', tone: 'success' },
  dropped: { label: 'Dropped', tone: 'default' },
};

/** The stories the phone publishes, and what became of each. */
export default async function AdminStoriesPage() {
  await requireAdminPage();

  const [phone, drafts] = await Promise.all([
    prisma.storyPhone.findFirst({ where: { revokedAt: null } }),
    prisma.storyDraft.findMany({ orderBy: { createdAt: 'desc' }, take: 30 }),
  ]);

  const statusOf = ({ status, postedBy }: (typeof drafts)[number]) =>
    status === 'posted'
      ? postedBy === 'phone'
        ? { label: 'Posted with a link', tone: 'success' as const }
        : { label: 'Posted without a link', tone: 'coral' as const }
      : (STATUS[status] ?? { label: status, tone: 'default' as const });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-ink">Instagram stories</h1>

      <Card className="space-y-3 p-5">
        <h2 className="text-lg font-bold text-ink">Phone</h2>
        <p className="text-sm text-muted">
          {!phone
            ? 'No phone is connected. Stories go out through the Instagram API, without a link that can be tapped.'
            : phone.lastSeenAt
              ? `Last seen ${formatDateTime(phone.lastSeenAt)}.`
              : 'Connected, and has not called yet.'}
        </p>
        <StoryPhoneConnect connected={phone !== null} />
      </Card>

      {drafts.length === 0 ? (
        <Card className="p-8 text-center text-muted">No story has been left for the phone yet.</Card>
      ) : (
        <Card className="divide-y divide-black/5 p-0 dark:divide-white/10">
          {drafts.map((draft) => {
            const { label, tone } = statusOf(draft);
            return (
              <div key={draft.id} className="space-y-1 p-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold text-ink">
                    {draft.title}
                    {draft.rehearsal ? ' · rehearsal' : ''}
                  </p>
                  <Badge tone={tone}>{label}</Badge>
                </div>
                <p className="break-all text-xs text-muted">
                  {formatDateTime(draft.createdAt)} · {draft.linkUrl}
                </p>
                {draft.error && (
                  <p className="text-xs text-red-600 dark:text-red-400">{draft.error}</p>
                )}
                {draft.screen && (
                  <details className="text-xs text-muted">
                    <summary className="cursor-pointer">What the phone saw</summary>
                    <pre className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface p-3">
                      {draft.screen}
                    </pre>
                  </details>
                )}
              </div>
            );
          })}
        </Card>
      )}
    </div>
  );
}
