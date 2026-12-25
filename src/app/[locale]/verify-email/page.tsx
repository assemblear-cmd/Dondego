import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { checkEmailVerificationToken, parseEmailVerificationToken } from '@/lib/email-verification';
import { Card, Container, LinkButton } from '@/components/ui';
import { ResendVerificationButton } from '@/components/auth/ResendVerificationButton';
import { getLocale } from '@/i18n/getLocale';
import { getDictionary, type Dictionary } from '@/i18n/config';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getLocale()).verifyEmail.metaTitle };
}

// Where the link in the confirmation email lands.
//
// Confirming unlocks one thing: claiming tickets and scanner invitations
// addressed to this email but not tied to the account — a guest purchase made
// before signing up. Everything else about the account already works, so no
// outcome on this page is a dead end.

type Outcome = 'verified' | 'already' | 'expired' | 'invalid' | 'missing';

async function applyToken(raw: string | undefined): Promise<Outcome> {
  if (!raw) return 'missing';

  const parsed = parseEmailVerificationToken(raw);
  if (!parsed) return 'invalid';

  const user = await prisma.user.findUnique({
    where: { id: parsed.userId },
    select: { id: true, email: true, emailVerifiedAt: true },
  });
  // A token naming an account that no longer exists is indistinguishable from a
  // forged one, and both get the same answer.
  if (!user) return 'invalid';

  const verdict = checkEmailVerificationToken(raw, user.email);
  if (verdict !== 'valid') return verdict;
  // Clicking twice is not an error — the second click reports the same success.
  if (user.emailVerifiedAt) return 'already';

  await prisma.user.update({
    where: { id: user.id },
    data: { emailVerifiedAt: new Date() },
  });
  return 'verified';
}

// Every outcome reads the visitor's own language, like the rest of the site.
function outcomeCopy(
  outcome: Outcome,
  t: Dictionary['verifyEmail']
): { title: string; body: string } {
  switch (outcome) {
    case 'verified':
      return { title: t.verifiedTitle, body: t.verifiedBody };
    case 'already':
      return { title: t.alreadyTitle, body: t.alreadyBody };
    case 'expired':
      return { title: t.expiredTitle, body: t.expiredBody };
    case 'invalid':
      return { title: t.invalidTitle, body: t.invalidBody };
    case 'missing':
      return { title: t.missingTitle, body: t.missingBody };
  }
}

export default async function VerifyEmailPage(props: {
  searchParams: Promise<{ token?: string }>;
}) {
  const searchParams = await props.searchParams;
  const outcome = await applyToken(searchParams.token);
  const t = getDictionary(await getLocale()).verifyEmail;
  const copy = outcomeCopy(outcome, t);
  const settled = outcome === 'verified' || outcome === 'already';
  // Only a signed-in visitor is offered a new link: the endpoint mails the
  // session's own account, never an address typed into a page.
  const user = settled ? null : await getCurrentUser();

  return (
    <Container className="max-w-xl py-16">
      <Card className="space-y-4 p-8 text-center">
        <h1 className="text-2xl font-bold text-ink">{copy.title}</h1>
        <p className="text-body">{copy.body}</p>

        {settled ? (
          <LinkButton href="/organizer/tickets" variant="primary">
            {t.viewTickets}
          </LinkButton>
        ) : user ? (
          <div className="flex justify-center">
            <ResendVerificationButton copy={t} />
          </div>
        ) : (
          <LinkButton href="/login?redirect=/verify-email" variant="primary">
            {t.signIn}
          </LinkButton>
        )}
      </Card>
    </Container>
  );
}
