import { NextResponse } from 'next/server';
import { locales } from '@/i18n/config';

// Client bootstrap config. Only publishable/publicly safe values belong
// here — never STRIPE_SECRET_KEY or other server secrets.

// Read at request time, not at build time. Nothing in here touches cookies or
// headers, so Next was free to prerender the route and freeze whatever
// STRIPE_PUBLISHABLE_KEY held during the build into a static file: a key absent
// from the build environment left the app with a permanent `null`, and rotating
// the key took a redeploy to reach anyone.
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({
    stripePublishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? null,
    minSupportedAppVersion: 1,
    defaultCurrency: 'CLP',
    locales,
  });
}
