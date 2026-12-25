import { NextResponse, type NextRequest } from 'next/server';
import { PATHNAME_HEADER } from '@/lib/request-path';
import { COOKIE_NAME } from '@/lib/session-cookie';
import { LOCALE_COOKIE, defaultLocale, isLocale, locales } from '@/i18n/config';
import { readCalendarFilter } from '@/lib/calendar-filters';
import { isExpiredDateKey } from '@/lib/calendar-window';
import { isEventCategory } from '@/lib/taxonomy';

// Two jobs, both of which have to happen before a page renders.
//
// The locale moves from a cookie into the path. Every route lives under a
// `[locale]` segment, so a page can read its language from its own params
// instead of calling `cookies()` — and a render that reads no per-visitor state
// is one Next can generate once and the edge can serve to everyone. The prefix
// stays invisible: this rewrites internally, so the address bar and every link
// still read dondego.cl/events.
//
// The prefix can also be written out. dondego.cl/en/events is the English
// edition as an address of its own — the one each page names in its hreflang,
// and so the one a search engine indexes and sends English readers to. Such a
// request already points at the segment it renders and passes straight through.
//
// The homepage also exists twice, and this picks which edition a reader gets.
// The public one is generated per language and cached; the one under /para-ti
// is the same page ordered by the venues and categories a signed-in reader
// follows, and is rendered per request because that order is theirs alone.
// Deciding here, on the session cookie, is what keeps the common case on the
// cached edition instead of making every visit dynamic for the sake of the few
// that are personal.
//
// Server Components cannot read the current URL either, so the authenticated
// areas get it through a header. That is what lets a login redirect return the
// visitor to the page they actually asked for — "Create event" while logged out
// has to come back to the create form, not to a dashboard.

/** Where a signed-in reader's homepage actually lives. */
const PERSONAL_HOME = '/para-ti';

/** A single day of the calendar, and nothing beneath it. */
const DAY_PAGE = /^\/calendario\/\d{4}-\d{2}-\d{2}$/;

/** The calendar itself, which is also where a day that has gone by leads. */
const CALENDAR = '/calendario';

/**
 * Where a filter of the calendar, or of one of its days, is actually rendered,
 * or null when the request is not one. The reader's address keeps
 * `?category=…`; the page behind it takes the filter as path segments, because
 * a page that reads its query string cannot be cached and these are the busiest
 * on the site. An unknown filter is left alone and the listing is shown whole,
 * as it always was.
 */
function filteredView(path: string, query: URLSearchParams): string | null {
  const category = query.get('category');
  if (DAY_PAGE.test(path)) return isEventCategory(category) ? `${path}/${category}` : null;
  if (path !== CALENDAR) return null;

  const filter = readCalendarFilter({
    vibe: query.get('vibe') ?? undefined,
    category: category ?? undefined,
  });
  if (filter.vibe) return `${CALENDAR}/filtro/vibe/${filter.vibe}`;
  if (filter.category) return `${CALENDAR}/filtro/category/${filter.category}`;
  return null;
}

/** Whether the path is a day too long past to still have a page. */
function isExpiredDay(path: string): boolean {
  return DAY_PAGE.test(path) && isExpiredDateKey(path.slice(CALENDAR.length + 1));
}

function localeFrom(req: NextRequest) {
  const saved = req.cookies.get(LOCALE_COOKIE)?.value;
  return isLocale(saved) ? saved : defaultLocale;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  const headers = new Headers(req.headers);
  headers.set(PATHNAME_HEADER, `${pathname}${search}`);

  // A path may already name its locale — an internal rewrite coming back
  // around, or someone typing the prefix by hand. Read it off and work with the
  // bare path either way, so both arrivals take the same decisions below.
  const prefix = locales.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  const locale = prefix ?? localeFrom(req);
  const path = prefix ? pathname.slice(prefix.length + 1) || '/' : pathname;

  // Answered here, before anything renders: old days are asked for mostly by
  // crawlers, and a redirect from the middleware costs none of the compute a
  // page would. A language written in the address is kept.
  if (isExpiredDay(path)) {
    const calendar = req.nextUrl.clone();
    calendar.pathname = prefix && prefix !== defaultLocale ? `/${prefix}${CALENDAR}` : CALENDAR;
    calendar.search = '';
    return NextResponse.redirect(calendar, 308);
  }

  // Only the homepage has a personal edition, and only a reader carrying a
  // session gets it. An expired cookie still lands there and simply gets the
  // public order back, which costs a render and nothing else.
  const filtered = filteredView(path, req.nextUrl.searchParams);
  const target =
    filtered ?? (path === '/' && req.cookies.has(COOKIE_NAME) ? PERSONAL_HOME : path);

  // A language in the address is a choice, the same as one made in the menu.
  // /en/hoy is where a search engine sends an English reader, and the links on
  // that page carry no prefix — without this the first click would drop them
  // back into Spanish. Written only when it would change something, so a
  // reader already in that language gets a response with no cookie on it.
  const remember = (res: NextResponse) => {
    if (prefix && req.cookies.get(LOCALE_COOKIE)?.value !== prefix) {
      res.cookies.set(LOCALE_COOKIE, prefix, { path: '/', maxAge: 31536000, sameSite: 'lax' });
    }
    return res;
  };

  if (prefix && target === path) return remember(NextResponse.next({ request: { headers } }));

  const url = req.nextUrl.clone();
  url.pathname = target === '/' ? `/${locale}` : `/${locale}${target}`;
  // The filter has moved into the path; left in the query as well it would be
  // one more thing for a cache to key on.
  if (filtered) {
    url.searchParams.delete('category');
    url.searchParams.delete('vibe');
  }
  return remember(NextResponse.rewrite(url, { request: { headers } }));
}

export const config = {
  // Everything the app renders, and nothing it merely serves: API routes keep
  // their own paths, `_next` is the build output, and a segment carrying a dot
  // is a file (sitemap.xml, robots.txt, the icons) that has no locale.
  matcher: ['/((?!api|_next|.*\\.).*)'],
};
