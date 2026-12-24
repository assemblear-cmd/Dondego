import { NextResponse } from 'next/server';
import {
  PASSWORD_RESET_COOKIE,
  PASSWORD_RESET_COOKIE_PATH,
  PASSWORD_RESET_TTL_MS,
  isPasswordResetTokenShape,
} from '@/lib/password-reset';

// Where the emailed link lands. It spends nothing — mail scanners open links
// before people do — and only moves the token out of the address bar: into an
// httpOnly cookie that the reset routes alone receive, then on to the form.
// The form page loads analytics; a token in its URL would be sent along.

export const runtime = 'nodejs';

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token');
  const response = NextResponse.redirect(new URL('/reset-password', req.url), 303);
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');

  if (isPasswordResetTokenShape(token)) {
    response.cookies.set(PASSWORD_RESET_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: PASSWORD_RESET_COOKIE_PATH,
      maxAge: Math.floor(PASSWORD_RESET_TTL_MS / 1000),
    });
  }
  return response;
}
