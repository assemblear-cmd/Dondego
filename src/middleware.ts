import { NextResponse, type NextRequest } from 'next/server';
import { PATHNAME_HEADER } from '@/lib/request-path';

// Server Components cannot read the current URL, so the authenticated areas
// get it via a request header. That is what lets a login redirect return the
// visitor to the page they actually asked for — "Create event" while logged
// out has to come back to the create form, not to a dashboard.

export function middleware(req: NextRequest) {
  const headers = new Headers(req.headers);
  headers.set(PATHNAME_HEADER, `${req.nextUrl.pathname}${req.nextUrl.search}`);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ['/organizer/:path*', '/admin/:path*', '/account/:path*'],
};
