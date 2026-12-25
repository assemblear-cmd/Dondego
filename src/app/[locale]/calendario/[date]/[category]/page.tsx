import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import type { Locale } from '@/i18n/config';
import { isEventCategory } from '@/lib/taxonomy';
import { DateListing, dateMetadata } from '../DateListing';

// One day, narrowed to one category.
//
// Readers never see this address. A chip links to /calendario/[date]?category=…
// and the middleware rewrites that here, because a page that reads its query
// string is rendered again for every request, and one that reads only its path
// is rendered once and cached. The filter is the same; where it is read from is
// what decides whether a crawler's visit costs compute.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

// Nothing is built ahead of time, and that is said out loud: an empty list is
// what lets Next cache each day the first time it is asked for.
export function generateStaticParams() {
  return [];
}

type CategoryDatePageProps = {
  params: Promise<{
    locale: Locale;
    date: string;
    category: string;
  }>;
};

export async function generateMetadata(props: CategoryDatePageProps): Promise<Metadata> {
  const params = await props.params;
  return dateMetadata(params.locale, params.date);
}

export default async function CategoryDatePage(props: CategoryDatePageProps) {
  const params = await props.params;
  if (!isEventCategory(params.category)) notFound();

  return <DateListing locale={params.locale} date={params.date} category={params.category} />;
}
