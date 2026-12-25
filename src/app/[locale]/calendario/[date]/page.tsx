import type { Metadata } from 'next';
import type { Locale } from '@/i18n/config';
import { DateListing, dateMetadata } from './DateListing';

// One day of the calendar.
//
// This page used to be rendered afresh for every request, because it read the
// category filter out of the query string. It was also the most-requested page
// on the site by a factor of twenty — crawlers walking from day to day — and
// those renders are what ran the host's compute allowance out. So it reads
// nothing from the request now: the locale and the date come from the path, the
// filtered view lives one segment deeper (see ./[category]/page.tsx), and a
// render is kept and served to everyone until it goes stale.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

// Nothing is built ahead of time, and that is said out loud: an empty list is
// what lets Next cache each day the first time it is asked for.
export function generateStaticParams() {
  return [];
}

type DatePageProps = {
  params: Promise<{
    locale: Locale;
    date: string;
  }>;
};

export async function generateMetadata(props: DatePageProps): Promise<Metadata> {
  const params = await props.params;
  return dateMetadata(params.locale, params.date);
}

export default async function DatePage(props: DatePageProps) {
  const params = await props.params;
  return <DateListing locale={params.locale} date={params.date} />;
}
