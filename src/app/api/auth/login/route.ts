import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { checkPassword, signToken, setAuthCookie } from '@/lib/auth';
import { loginSchema } from '@/lib/validations';
import { clientIp, consumeRateLimit, resetRateLimit, tooManyRequests } from '@/lib/rate-limit';

export async function POST(req: Request) {
  // Brute-force protection. The scopes are shared with /api/v1/auth/login so
  // alternating endpoints does not double the attempt budget.
  const ipLimit = await consumeRateLimit('login_ip', clientIp(req.headers));
  if (!ipLimit.ok) return tooManyRequests(ipLimit);

  const body = await req.json();
  const result = loginSchema.safeParse(body);

  if (!result.success) {
    return NextResponse.json(
      { error: result.error.issues[0]?.message },
      { status: 400 }
    );
  }

  const { email, password } = result.data;

  const emailLimit = await consumeRateLimit('login_email', email.toLowerCase());
  if (!emailLimit.ok) return tooManyRequests(emailLimit);

  // Case-insensitive so accounts registered before emails were canonicalized
  // (e.g. "John@Example.com") can still sign in. registerSchema lower-cases the
  // input, so this matches whatever casing the row happens to carry.
  const user = await prisma.user.findFirst({
    where: { email: { equals: email, mode: 'insensitive' } },
  });
  const passwordOk = await checkPassword(password, user?.passwordHash);
  if (!user || !passwordOk) {
    return NextResponse.json(
      { error: 'Invalid email or password.' },
      { status: 401 }
    );
  }

  // Successful login clears the per-email budget so real users never
  // accumulate lockout from their own activity.
  await resetRateLimit('login_email', email.toLowerCase());

  const token = await signToken(
    { id: user.id, email: user.email, name: user.name, role: user.role as 'visitor' | 'organizer' },
    user.sessionVersion
  );
  await setAuthCookie(token);

  return NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
}
