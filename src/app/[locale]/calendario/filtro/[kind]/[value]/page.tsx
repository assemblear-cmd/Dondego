import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import type { Locale } from '@/i18n/config';
import { readCalendarFilter } from '@/lib/calendar-filters';
import { CalendarListing, calendarMetadata } from '../../../CalendarListing';

// The calendar narrowed to one idea or one category.
//
// Readers never see this address. A chip links to /calendario?vibe=… or
// ?category=… and the middleware rewrites that here, for the reason a day's
// filter is served the same way (see ../../../[date]/[category]/page.tsx): a
// page that reads its query string is rendered again for every request.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

// Nothing is built ahead of time; an empty list is what lets Next cache each
// filter the first time it is asked for.
export function generateStaticParams() {
  return [];
}

type FilteredCalendarProps = {
  params: Promise<{ locale: Locale; kind: string; value: string }>;
};

/** The filter the path names. Empty when it names none the calendar has. */
function filterFrom({ kind, value }: { kind: string; value: string }) {
  return readCalendarFilter({ [kind]: value });
}

export async function generateMetadata(props: FilteredCalendarProps): Promise<Metadata> {
  const params = await props.params;
  return calendarMetadata(params.locale, filterFrom(params));
}

export default async function FilteredCalendarPage(props: FilteredCalendarProps) {
  const params = await props.params;
  const filter = filterFrom(params);
  if (!filter.vibe && !filter.category) notFound();

  return <CalendarListing locale={params.locale} {...filter} />;
}
