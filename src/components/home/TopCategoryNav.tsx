import { EventCategoryStrip } from '@/components/events/EventCategoryStrip';
import { getLocale } from '@/i18n/getLocale';
import { eventCategoryLabel, getHomeNav } from '@/i18n/homeNav';
import { getEventCategoryCounts } from '@/lib/data/categoryCounts';

// The navigation strip at the very top of the homepage, data-driven: only
// aggregator categories that actually have upcoming events, ordered
// left-to-right by event count. The curated topic links that used to sit in a
// second strip below it now live only in the mobile menu. Presentation is the
// shared EventCategoryStrip, so it matches the listing pages exactly.
export async function TopCategoryNav() {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const categories = await getEventCategoryCounts();

  return (
    <EventCategoryStrip
      ariaLabel={nav.primaryAria}
      items={categories.map(({ category, count }) => ({
        key: category,
        label: eventCategoryLabel(locale, category),
        href: `/calendario?category=${category}`,
        count,
      }))}
    />
  );
}
