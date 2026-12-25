import type { Metadata } from 'next';
import { HomeFeed } from '@/components/home/HomeFeed';
import { JsonLd } from '@/components/seo/JsonLd';
import { getDictionary, type Locale } from '@/i18n/config';
import { localeAlternates } from '@/lib/seo';
import { webSiteJsonLd } from '@/lib/structured-data';

// The public homepage: generated once per language and served to everyone from
// the edge, because nothing in it depends on who is asking. A signed-in reader
// does not land here — middleware sends them to the personalized edition in
// ./para-ti, which is the same page ordered by what they follow. Splitting the
// two is what lets the overwhelmingly common case stay cached instead of every
// visit going to a lambda for the sake of the few that are personal.
//
// The catalogue behind it is rewritten by a daily cron, so the page is rebuilt
// on the same window the listing cache already uses.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

// The title and description come from the layout; only the address is the
// homepage's own.
export async function generateMetadata(props: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const params = await props.params;
  return { alternates: localeAlternates('/', params.locale) };
}

export default async function HomePage(props: { params: Promise<{ locale: Locale }> }) {
  const params = await props.params;
  return (
    <>
      {/* Only here, not on the signed-in edition: that one is never indexed. */}
      <JsonLd data={webSiteJsonLd(getDictionary(params.locale).meta.description)} />
      <HomeFeed locale={params.locale} prefs={null} />
    </>
  );
}
