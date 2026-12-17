import type { Metadata } from 'next';
import { HomeFeed } from '@/components/home/HomeFeed';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';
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
export const revalidate = LISTING_REVALIDATE_SECONDS;

// The title and description come from the layout; only the address is the
// homepage's own.
export function generateMetadata({ params }: { params: { locale: Locale } }): Metadata {
  return { alternates: localeAlternates('/', params.locale) };
}

export default async function HomePage({ params }: { params: { locale: Locale } }) {
  return (
    <>
      {/* Only here, not on the signed-in edition: that one is never indexed. */}
      <JsonLd data={webSiteJsonLd(getDictionary(params.locale).meta.description)} />
      <HomeFeed locale={params.locale} prefs={null} />
    </>
  );
}
