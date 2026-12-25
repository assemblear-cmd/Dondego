import type { Metadata } from 'next';
import type { Locale } from '@/i18n/config';
import { CalendarListing, calendarMetadata } from './CalendarListing';

// The whole calendar: every day of the next few weeks.
//
// It reads nothing from the request, so a render is kept and served to
// everyone. Its filters live at addresses of their own underneath — see
// ./filtro/[kind]/[value]/page.tsx.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

type CalendarPageProps = {
  params: Promise<{ locale: Locale }>;
};

export async function generateMetadata(props: CalendarPageProps): Promise<Metadata> {
  const params = await props.params;
  return calendarMetadata(params.locale, {});
}

export default async function CalendarPage(props: CalendarPageProps) {
  const params = await props.params;
  return <CalendarListing locale={params.locale} />;
}
