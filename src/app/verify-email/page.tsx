import type { Metadata } from 'next';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { checkEmailVerificationToken, parseEmailVerificationToken } from '@/lib/email-verification';
import { Card, Container, LinkButton } from '@/components/ui';
import { ResendVerificationButton } from '@/components/auth/ResendVerificationButton';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Confirm your email' };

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

const COPY: Record<Outcome, { title: string; body: string }> = {
  verified: {
    title: 'Email confirmed ✓',
    body: 'Tickets and scanner invitations sent to this address now belong to your account.',
  },
  already: {
    title: 'Already confirmed',
    body: 'This address was confirmed earlier. There is nothing else to do.',
  },
  expired: {
    title: 'This link has expired',
    body: 'Confirmation links are valid for 7 days. Sign in and ask for a fresh one.',
  },
  invalid: {
    title: 'This link is not valid',
    body: 'It may have been mistyped, or cut short by a mail client. Sign in and ask for a fresh one.',
  },
  missing: {
    title: 'Confirm your email',
    body: 'Open the link from the confirmation email, or send yourself a new one.',
  },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: { token?: string };
}) {
  const outcome = await applyToken(searchParams.token);
  const copy = COPY[outcome];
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
            View my tickets
          </LinkButton>
        ) : user ? (
          <div className="flex justify-center">
            <ResendVerificationButton />
          </div>
        ) : (
          <LinkButton href="/login?redirect=/verify-email" variant="primary">
            Sign in
          </LinkButton>
        )}
      </Card>
    </Container>
  );
}
