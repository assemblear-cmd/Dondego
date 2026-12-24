import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hashPassword, signToken, setAuthCookie } from '@/lib/auth';
import { registerSchema } from '@/lib/validations';
import { clientIp, consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';
import { sendVerificationEmail } from '@/lib/email/verification-email';

export async function POST(req: Request) {
  // Mass-registration protection; budget shared with /api/v1/auth/register.
  const limit = await consumeRateLimit('register_ip', clientIp(req.headers));
  if (!limit.ok) return tooManyRequests(limit);

  const body = await req.json();
  const result = registerSchema.safeParse(body);

  if (!result.success) {
    return NextResponse.json(
      { error: result.error.issues[0]?.message },
      { status: 400 }
    );
  }

  const { name, email, password, role } = result.data;

  // Must be case-insensitive: the address is lower-cased above, so a plain
  // lookup would miss a legacy row stored as "Victim@example.com" and happily
  // create a second account for the same person — which is the takeover this
  // normalization exists to prevent.
  const existing = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
  });
  if (existing) {
    return NextResponse.json(
      { error: 'An account with this email already exists.' },
      { status: 409 }
    );
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: { name, email, passwordHash, role },
  });

  // Confirming the address is what later lets this account claim tickets and
  // scanner invitations addressed to it. The account works either way, so a
  // mail outage costs the email and nothing else.
  await sendVerificationEmail({ id: user.id, email: user.email });

  const token = await signToken(
    { id: user.id, email: user.email, name: user.name, role: user.role as 'visitor' | 'organizer' },
    user.sessionVersion
  );
  await setAuthCookie(token);

  return NextResponse.json(
    { user: { id: user.id, email: user.email, name: user.name, role: user.role } },
    { status: 201 }
  );
}
