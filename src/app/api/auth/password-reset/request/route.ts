import { after, NextResponse } from 'next/server';
import { passwordResetRequestSchema } from '@/lib/validations';
import { requestPasswordReset } from '@/lib/password-reset';
import { clientIp, consumeRateLimit, emailKey, tooManyRequests } from '@/lib/rate-limit';

// Asks for a reset link. The answer never says whether the address has an
// account: it is the same body, the same status, and — because the lookup and
// the mailing run after the response is sent — the same timing either way.

export const runtime = 'nodejs';

const ACCEPTED = { ok: true } as const;

export async function POST(req: Request) {
  const ipLimit = await consumeRateLimit('password_reset_ip', clientIp(req.headers));
  if (!ipLimit.ok) return tooManyRequests(ipLimit);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const parsed = passwordResetRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Enter a valid email address.' }, { status: 400 });
  }
  const { email } = parsed.data;

  // The address budget is spent whether or not an account exists, and running
  // out of it changes nothing visible: the link is simply not sent again.
  // Answering 429 here would only tell the asker which addresses they have
  // been probing.
  if ((await consumeRateLimit('password_reset_email', emailKey(email))).ok) {
    after(async () => {
      try {
        await requestPasswordReset(email);
      } catch (error) {
        console.error('[password-reset] Could not issue a reset link:', error);
      }
    });
  }

  return NextResponse.json(ACCEPTED, { status: 202 });
}
