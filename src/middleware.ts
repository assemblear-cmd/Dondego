import { NextResponse, type NextRequest } from 'next/server';
import { PATHNAME_HEADER } from '@/lib/request-path';
import { LOCALE_COOKIE, defaultLocale, isLocale, locales } from '@/i18n/config';

// Two jobs, both of which have to happen before a page renders.
//
// The locale moves from a cookie into the path. Every route lives under a
// `[locale]` segment, so a page can read its language from its own params
// instead of calling `cookies()` — and a render that reads no per-visitor state
// is one Next can generate once and the edge can serve to everyone. The prefix
// stays invisible: this rewrites internally, so the address bar, every link and
// every indexed URL still read dondego.cl/events.
//
// Server Components cannot read the current URL either, so the authenticated
// areas get it through a header. That is what lets a login redirect return the
// visitor to the page they actually asked for — "Create event" while logged out
// has to come back to the create form, not to a dashboard.

function localeFrom(req: NextRequest) {
  const saved = req.cookies.get(LOCALE_COOKIE)?.value;
  return isLocale(saved) ? saved : defaultLocale;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  const headers = new Headers(req.headers);
  headers.set(PATHNAME_HEADER, `${pathname}${search}`);

  // A path that already names its locale is either an internal rewrite coming
  // back around or someone typing the prefix by hand; either way it is already
  // pointing at the right segment.
  const prefixed = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (prefixed) return NextResponse.next({ request: { headers } });

  const url = req.nextUrl.clone();
  url.pathname = `/${localeFrom(req)}${pathname}`;
  return NextResponse.rewrite(url, { request: { headers } });
}

export const config = {
  // Everything the app renders, and nothing it merely serves: API routes keep
  // their own paths, `_next` is the build output, and a segment carrying a dot
  // is a file (sitemap.xml, robots.txt, the icons) that has no locale.
  matcher: ['/((?!api|_next|.*\\.).*)'],
};
