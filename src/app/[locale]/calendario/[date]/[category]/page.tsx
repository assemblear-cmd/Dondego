import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import type { Locale } from '@/i18n/config';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';
import { isEventCategory } from '@/lib/taxonomy';
import { DateListing, dateMetadata } from '../DateListing';

// One day, narrowed to one category.
//
// Readers never see this address. A chip links to /calendario/[date]?category=…
// and the middleware rewrites that here, because a page that reads its query
// string is rendered again for every request, and one that reads only its path
// is rendered once and cached. The filter is the same; where it is read from is
// what decides whether a crawler's visit costs compute.
export const revalidate = LISTING_REVALIDATE_SECONDS;

// Nothing is built ahead of time, and that is said out loud: an empty list is
// what lets Next cache each day the first time it is asked for.
export function generateStaticParams() {
  return [];
}

type CategoryDatePageProps = {
  params: {
    locale: Locale;
    date: string;
    category: string;
  };
};

export function generateMetadata({ params }: CategoryDatePageProps): Metadata {
  return dateMetadata(params.locale, params.date);
}

export default function CategoryDatePage({ params }: CategoryDatePageProps) {
  if (!isEventCategory(params.category)) notFound();

  return <DateListing locale={params.locale} date={params.date} category={params.category} />;
}
