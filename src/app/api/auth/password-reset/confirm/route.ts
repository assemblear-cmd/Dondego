import { NextResponse, type NextRequest } from 'next/server';
import { clearAuthCookie } from '@/lib/auth';
import { passwordResetSchema } from '@/lib/validations';
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_COOKIE_PATH,
  resetPassword,
} from '@/lib/password-reset';
import { clientIp, consumeRateLimit, tooManyRequests } from '@/lib/rate-limit';

// Sets the new password. The token comes from the cookie the emailed link left
// (./link/route.ts), never from the body.

export const runtime = 'nodejs';

const INVALID_LINK = 'This reset link is invalid or has expired. Ask for a new one.';

export async function POST(req: NextRequest) {
  const limit = await consumeRateLimit('password_reset_confirm_ip', clientIp(req.headers));
  if (!limit.ok) return tooManyRequests(limit);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const parsed = passwordResetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Choose a longer password.' },
      { status: 400 }
    );
  }

  const token = req.cookies.get(PASSWORD_RESET_COOKIE)?.value ?? '';
  const outcome = await resetPassword(token, parsed.data.password);

  const response =
    outcome === 'reset'
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: INVALID_LINK }, { status: 400 });
  // Spent or dead, the token has nothing left to do in this browser.
  response.cookies.set(PASSWORD_RESET_COOKIE, '', {
    httpOnly: true,
    path: PASSWORD_RESET_COOKIE_PATH,
    maxAge: 0,
  });
  if (outcome === 'reset') {
    // The reset ended every session, this browser's included; drop the cookie
    // that now points at nothing.
    await clearAuthCookie();
  }
  return response;
}
