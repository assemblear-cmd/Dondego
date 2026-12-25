import type { Metadata } from 'next';
import { HomeFeed } from '@/components/home/HomeFeed';
import { getCurrentUser } from '@/lib/auth';
import { getUserPreferences } from '@/lib/personalization';
import type { Locale } from '@/i18n/config';

// The homepage as a signed-in reader sees it: the same tiles, led by the venues
// and the categories they chose during onboarding. Middleware serves it at "/"
// to anyone carrying a session cookie, so this path is an implementation
// detail rather than somewhere a reader is sent.
//
// Ordering by what one person follows is per-visitor by definition, so this
// edition is rendered per request. Its catalogue read is the same cached one
// the public edition uses, so the cost is the render, not the database.
export const dynamic = 'force-dynamic';

// Reachable, but never a search result: it is the homepage with a different
// order, and letting it be indexed would put the same page in twice.
export const metadata: Metadata = { robots: { index: false, follow: true } };

export default async function PersonalHomePage(props: { params: Promise<{ locale: Locale }> }) {
  const params = await props.params;
  const user = await getCurrentUser();
  // A stale or forged cookie gets the reader here with nobody behind it; the
  // page then simply draws the public order rather than failing.
  const prefs = user ? await getUserPreferences(user.id) : null;

  return <HomeFeed locale={params.locale} prefs={prefs} />;
}
