import Link from 'next/link';
import clsx from 'clsx';
import { Container } from '@/components/ui';
import { CategoryMoreMenu } from '@/components/home/CategoryMoreMenu';
import { getLocale } from '@/i18n/getLocale';
import { eventCategoryLabel, getHomeNav, navSectionTitles } from '@/i18n/homeNav';
import { getEventCategoryCounts } from '@/lib/data/categoryCounts';
import { getVibeNavLinks } from '@/lib/data/navSections';

// The navigation strip at the very top of the homepage (afisha-style),
// data-driven: only aggregator categories that actually have upcoming events,
// ordered left-to-right by event count. The curated topic links that used to
// sit in a second strip below it now live only in the mobile menu.
export async function TopCategoryNav() {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const sections = navSectionTitles(locale);
  const [categories, vibes] = await Promise.all([
    getEventCategoryCounts(),
    getVibeNavLinks(locale),
  ]);

  return (
    <div className="border-b border-[#E7E2EF] text-base font-bold uppercase tracking-wide sm:text-xs">
      {/* Dark strip — live categories, busiest first */}
      {categories.length > 0 && (
        <div className="border-b border-coral/60 bg-white sm:border-b-0 sm:bg-neutral-900">
          <Container>
            {/* No horizontal scrolling: a strip that has to be dragged hides
                half its content behind a gesture nobody makes. Show what fits
                the viewport and put the whole list one click away under More.
                The cut-offs differ per breakpoint because "what fits" does. */}
            <nav
              aria-label={nav.primaryAria}
              className="-mx-3 flex items-center overflow-hidden py-3 sm:py-2.5"
            >
              {categories.map(({ category, count }, index) => (
                <Link
                  key={category}
                  href={`/calendario?category=${category}`}
                  className={clsx(
                    'whitespace-nowrap border-l border-[#D8D0E5] px-3 text-[#1E0A3C] no-underline first:border-l-0 hover:text-coral sm:border-white/15 sm:text-white/90 sm:hover:text-white',
                    index >= 3 && 'hidden sm:inline',
                    index >= 6 && 'sm:hidden lg:inline',
                    index >= 9 && 'lg:hidden'
                  )}
                >
                  {eventCategoryLabel(locale, category)}
                  <span className="ml-1 font-normal opacity-60">{count}</span>
                </Link>
              ))}

              {/* More opens both ways into the catalogue at once: the ideas
                  ("Esta noche", "Gratis", "Con niños" — see lib/event-vibes.ts)
                  above the categories the strip itself is made of. They lead
                  because a reader deciding what to do tonight is not looking
                  for a genre. */}
              <CategoryMoreMenu
                locale={locale}
                groups={[
                  { title: sections.ideas, items: vibes },
                  {
                    title: sections.browse,
                    items: categories.map(({ category, count }) => ({
                      href: `/calendario?category=${category}`,
                      label: eventCategoryLabel(locale, category),
                      count,
                    })),
                  },
                ]}
              />
            </nav>
          </Container>
        </div>
      )}
    </div>
  );
}
