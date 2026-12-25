import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ApiError, errorHandler } from '@/lib/api-error';
import { requireUser } from '@/lib/authz';
import { consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';
import { sendVerificationEmail } from '@/lib/email/verification-email';

// Sends the address-confirmation link again — always to the account that is
// signed in, never to an address named in the request, so this cannot be turned
// into a way to mail strangers. The link itself is handled by /verify-email.

export async function POST() {
  try {
    const user = await requireUser();

    const limit = await consumeRateLimit('email_verification_user', user.id);
    if (!limit.ok) return tooManyRequests(limit);

    // The address comes from the row rather than from the session: a JWT issued
    // before an address change would otherwise send the link to the old inbox.
    const record = await prisma.user.findUnique({
      where: { id: user.id },
      select: { email: true, emailVerifiedAt: true },
    });
    if (!record) throw new ApiError(404, 'Account not found.');
    if (record.emailVerifiedAt) {
      return NextResponse.json({ ok: true, alreadyVerified: true });
    }

    const sent = await sendVerificationEmail({ id: user.id, email: record.email });
    if (!sent) {
      throw new ApiError(503, 'Could not send the email right now. Please try again later.');
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorHandler(error);
  }
}
