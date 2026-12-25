import { NextResponse } from 'next/server';
import { clearAuthCookie, getCurrentUser, revokeSessions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

// "Sign out on all devices": raises the account's session version, which ends
// every session token it was ever issued (src/lib/auth.ts), on the web and in
// the app alike, then signs this browser out the ordinary way.

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (user) await revokeSessions(prisma, user.id);
  await clearAuthCookie();
  return NextResponse.redirect(new URL('/', req.url), 303);
}
