import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { PATHNAME_HEADER } from '@/lib/request-path';

// The middleware decides two things before anything renders: which language a
// page is drawn in, and whether the reader gets the cached homepage or the
// personalized one. Both are invisible in the URL, so they are only ever
// checked here.

function request(path: string, cookies: Record<string, string> = {}) {
  const req = new NextRequest(new URL(`https://dondego.cl${path}`));
  for (const [name, value] of Object.entries(cookies)) req.cookies.set(name, value);
  return req;
}

/** Where the request was actually sent, as opposed to what the reader typed. */
function rewrittenTo(res: Response): string | null {
  const destination = res.headers.get('x-middleware-rewrite');
  return destination ? new URL(destination).pathname : null;
}

describe('the locale prefix', () => {
  it('sends a reader with no language cookie to the Spanish edition', () => {
    expect(rewrittenTo(middleware(request('/events')))).toBe('/es/events');
  });

  it('follows the language cookie', () => {
    expect(rewrittenTo(middleware(request('/events', { NEXT_LOCALE: 'en' })))).toBe('/en/events');
  });

  it('ignores a cookie naming a language the site does not have', () => {
    expect(rewrittenTo(middleware(request('/events', { NEXT_LOCALE: 'fr' })))).toBe('/es/events');
  });

  it('leaves a path that already names its locale alone', () => {
    // No rewrite header at all: the request is already pointing at the segment
    // it should render, so it passes straight through.
    expect(rewrittenTo(middleware(request('/en/events')))).toBeNull();
  });

  it('remembers a language named in the address', () => {
    // /en/hoy is where a search engine sends an English reader. The links on
    // that page carry no prefix, so the choice has to outlive the first click.
    const res = middleware(request('/en/hoy'));
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('en');
  });

  it('lets the address outrank a cookie that says otherwise', () => {
    const res = middleware(request('/en/hoy', { NEXT_LOCALE: 'es' }));
    expect(res.cookies.get('NEXT_LOCALE')?.value).toBe('en');
  });

  it('writes no cookie when there is nothing to change', () => {
    expect(middleware(request('/en/hoy', { NEXT_LOCALE: 'en' })).cookies.get('NEXT_LOCALE')).toBeUndefined();
    // An address with no language in it never touches the cookie at all.
    expect(middleware(request('/hoy')).cookies.get('NEXT_LOCALE')).toBeUndefined();
    expect(middleware(request('/hoy', { NEXT_LOCALE: 'en' })).cookies.get('NEXT_LOCALE')).toBeUndefined();
  });

  it('keeps the reader on the address they typed', () => {
    // A rewrite, never a redirect — the browser is not told to go anywhere, so
    // dondego.cl/events stays dondego.cl/events and stays indexed as itself.
    const res = middleware(request('/events'));
    expect(res.headers.get('location')).toBeNull();
    expect(res.status).toBe(200);
  });

  it('tells the authenticated areas which URL was asked for', () => {
    // Server Components cannot read the URL, and the login redirect needs it.
    const res = middleware(request('/organizer/events?tab=past'));
    expect(res.headers.get('x-middleware-request-' + PATHNAME_HEADER)).toBe(
      '/organizer/events?tab=past'
    );
  });
});

describe("a day's category filter", () => {
  // The day pages are cached, and a page that reads its query string cannot
  // be. So the filter a reader sees in the query is handed to the page as a
  // path segment, and this is the only place that hand-over happens.
  //
  // The clock is held still because a day only has a page for a week after it
  // passes. Past that the middleware answers with a redirect to the calendar,
  // and there is no filter left to hand over.

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T15:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reaches the page as a path segment, not a query', () => {
    const res = middleware(request('/calendario/2026-12-20?category=concierto'));
    const destination = new URL(res.headers.get('x-middleware-rewrite')!);
    expect(destination.pathname).toBe('/es/calendario/2026-12-20/concierto');
    expect(destination.searchParams.has('category')).toBe(false);
  });

  it('follows the language cookie like any other page', () => {
    const res = middleware(
      request('/calendario/2026-12-20?category=concierto', { NEXT_LOCALE: 'en' })
    );
    expect(rewrittenTo(res)).toBe('/en/calendario/2026-12-20/concierto');
  });

  it('applies to a path that already names its locale', () => {
    const res = middleware(request('/en/calendario/2026-12-20?category=concierto'));
    expect(rewrittenTo(res)).toBe('/en/calendario/2026-12-20/concierto');
  });

  it('shows the whole day for a category the site does not have', () => {
    const res = middleware(request('/calendario/2026-12-20?category=nope'));
    expect(rewrittenTo(res)).toBe('/es/calendario/2026-12-20');
  });

  it("serves the whole calendar's filters the same way", () => {
    const category = middleware(request('/calendario?category=concierto'));
    expect(rewrittenTo(category)).toBe('/es/calendario/filtro/category/concierto');
    // One filter at a time, and the idea is the one the heading prints.
    const both = middleware(request('/en/calendario?vibe=gratis&category=concierto'));
    const destination = new URL(both.headers.get('x-middleware-rewrite')!);
    expect(destination.pathname).toBe('/en/calendario/filtro/vibe/gratis');
    expect(destination.search).toBe('');
  });

  it('shows the whole calendar for a filter it does not have', () => {
    expect(rewrittenTo(middleware(request('/calendario')))).toBe('/es/calendario');
    expect(rewrittenTo(middleware(request('/calendario?category=nope')))).toBe('/es/calendario');
  });
});

describe('the two editions of the homepage', () => {
  it('gives a reader with no session the cacheable one', () => {
    expect(rewrittenTo(middleware(request('/')))).toBe('/es');
  });

  it('gives a reader carrying a session the personalized one', () => {
    expect(rewrittenTo(middleware(request('/', { afisha_token: 'anything' })))).toBe('/es/para-ti');
  });

  it('personalizes in the reader\'s own language', () => {
    const res = middleware(request('/', { afisha_token: 'anything', NEXT_LOCALE: 'en' }));
    expect(rewrittenTo(res)).toBe('/en/para-ti');
  });

  it('personalizes for someone who typed the locale themselves', () => {
    expect(rewrittenTo(middleware(request('/es', { afisha_token: 'anything' })))).toBe(
      '/es/para-ti'
    );
  });

  it('splits only the homepage, not every page a signed-in reader opens', () => {
    // The rest of the site is the same for everyone, and making it dynamic for
    // anyone holding a cookie would give back the caching this exists for.
    expect(rewrittenTo(middleware(request('/events', { afisha_token: 'anything' })))).toBe(
      '/es/events'
    );
  });
});

describe('a day that has gone by', () => {
  // Search engines and assistants keep sending readers to old days. A 404 left
  // them with nowhere to go; the calendar is what they were after.

  it('leads to the calendar, for good', () => {
    const res = middleware(request('/calendario/2020-01-01'));
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe('https://dondego.cl/calendario');
  });

  it('drops the category and keeps the language of the address', () => {
    const res = middleware(request('/en/calendario/2020-01-01?category=concierto'));
    expect(res.headers.get('location')).toBe('https://dondego.cl/en/calendario');
  });

  it('leaves alone a date that never existed and a day still to come', () => {
    for (const path of ['/calendario/2020-02-31', '/calendario/2099-01-01']) {
      expect(middleware(request(path)).headers.get('location')).toBeNull();
    }
  });
});
