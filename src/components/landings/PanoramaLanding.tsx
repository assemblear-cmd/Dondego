import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { JsonLd } from '@/components/seo/JsonLd';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { comunaName } from '@/lib/comunas';
import { keepUntil } from '@/lib/data/cache';
import { getComunaCounts, getLandingShows } from '@/lib/data/landingShows';
import { listedShowHref } from '@/lib/event-href';
import { landingBreadcrumbs, landingCopy } from '@/lib/landing-copy';
import {
  CATEGORY_LANDINGS,
  CHEAP_LANDING,
  FREE_LANDING,
  LANDING_PERIODS,
  landingPath,
  type Landing,
} from '@/lib/landings';
import { absoluteUrl, localeAlternates, localePath } from '@/lib/seo';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from '@/lib/structured-data';
import { dateKeyRange, santiagoDateKey } from '@/lib/weekend';

// A landing page: one answer to one search — "panoramas hoy", "conciertos en
// Santiago", "panoramas gratis fin de semana". Every address in
// src/lib/landings.ts is drawn by this one component, so they differ only in
// what they filter by and never in how they look or what they tell a crawler.

/**
 * A row of filter links. On a phone it is one line that scrolls sideways —
 * wrapped, the two rows filled the whole first screen and pushed the listing
 * they filter out of sight. From tablet width up there is room to wrap.
 */
const PILL_ROW =
  '-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0';

/** How many listings the ItemList names; the page itself shows all of them. */
const ITEM_LIST_LIMIT = 30;

async function loadLanding(locale: Locale, landing: Landing) {
  const todayKey = santiagoDateKey(new Date());
  // "Hoy" stops being today at midnight, whatever else is still fresh.
  if (landing.period) await keepUntil(dateKeyRange(todayKey).endExclusive);
  const shows = await getLandingShows(landing, todayKey);
  return { shows, todayKey, copy: landingCopy(locale, landing, todayKey, shows) };
}

export async function landingMetadata(locale: Locale, landing: Landing): Promise<Metadata> {
  const { shows, copy } = await loadLanding(locale, landing);
  const path = landingPath(landing);
  return {
    title: copy.heading,
    description: copy.description,
    alternates: localeAlternates(path, locale),
    openGraph: {
      title: copy.heading,
      description: copy.description,
      url: localePath(path, locale),
    },
    // An empty listing is a real state — a Tuesday with no stand-up — but it
    // is not a page worth a place in a search result. The links on it are
    // still followed, and the page indexes again the day it fills.
    ...(shows.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

function Pill({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-semibold no-underline transition-colors ${
        active
          ? 'border-coral bg-coral text-white'
          : 'border-ink/15 text-ink hover:border-coral hover:text-coral'
      }`}
    >
      {children}
    </Link>
  );
}

export async function PanoramaLanding({ locale, landing }: { locale: Locale; landing: Landing }) {
  const t = getDictionary(locale).landings;
  const { shows, todayKey, copy } = await loadLanding(locale, landing);
  const periodNames = t.periodNames as Record<string, string>;
  // Where: offered on a comuna's own page, and on the pages that filter by
  // nothing else. Under /conciertos a comuna would have to drop the concerts,
  // since a kind and a comuna together have no address.
  const showComunas = Boolean(landing.comuna) || !landing.filter;
  const comunas = showComunas ? (await getComunaCounts()).map((comuna) => comuna.slug) : [];
  // The comuna being read is in the row even on a week it has nothing on.
  if (landing.comuna && !comunas.includes(landing.comuna)) comunas.unshift(landing.comuna);

  return (
    <main className="min-h-screen bg-surface">
      <JsonLd
        data={itemListJsonLd(
          copy.heading,
          shows.slice(0, ITEM_LIST_LIMIT).map((show) => ({
            name: show.title,
            url: absoluteUrl(listedShowHref(show)),
          }))
        )}
      />
      <JsonLd data={faqJsonLd(copy.questions)} />
      <JsonLd data={breadcrumbJsonLd(landingBreadcrumbs(locale, landing, todayKey))} />

      <div className="bg-card py-7">
        <Container size="wide">
          <p className="text-sm font-bold uppercase tracking-wide text-coral">{t.eyebrow}</p>
          <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {copy.heading}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {shows.length === 1 ? t.countOne : fill(t.count, { count: shows.length })}
          </p>

          {/* The two things a reader narrows by, each a row of links to the
              neighbouring landing. They are the menu here, and they are also
              how a crawler gets from any one of these pages to all the rest. */}
          <nav aria-label={t.whenAria} className={`mt-5 ${PILL_ROW}`}>
            <Pill href={landingPath({ filter: landing.filter })} active={!landing.period}>
              {t.anyTime}
            </Pill>
            {LANDING_PERIODS.map((period) => (
              <Pill
                key={period}
                href={landingPath({ filter: landing.filter, period })}
                active={landing.period === period}
              >
                {periodNames[period]}
              </Pill>
            ))}
          </nav>
          {!landing.comuna && (
            <nav aria-label={t.whatAria} className={`mt-2 ${PILL_ROW}`}>
              <Pill href={landingPath({ period: landing.period })} active={!landing.filter}>
                {t.allKinds}
              </Pill>
              <Pill
                href={landingPath({ filter: FREE_LANDING, period: landing.period })}
                active={landing.free}
              >
                {t.free}
              </Pill>
              <Pill
                href={landingPath({ filter: CHEAP_LANDING, period: landing.period })}
                active={Boolean(landing.cheap)}
              >
                {t.cheap}
              </Pill>
              {CATEGORY_LANDINGS.map(({ slug, category }) => (
                <Pill
                  key={slug}
                  href={landingPath({ filter: slug, period: landing.period })}
                  active={landing.category === category}
                >
                  {eventCategoryLabel(locale, category)}
                </Pill>
              ))}
            </nav>
          )}
          {comunas.length > 0 && (
            <nav aria-label={t.whereAria} className={`mt-2 ${PILL_ROW}`}>
              <Pill href={landingPath({ period: landing.period })} active={!landing.comuna}>
                {t.allComunas}
              </Pill>
              {comunas.map((slug) => (
                <Pill
                  key={slug}
                  href={landingPath({ filter: slug, period: landing.period })}
                  active={landing.comuna === slug}
                >
                  {comunaName(slug)}
                </Pill>
              ))}
            </nav>
          )}
        </Container>
      </div>

      <Container size="wide" className="py-6">
        {shows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-ink/15 bg-card/60 px-4 py-12 text-center">
            <p className="text-lg font-semibold text-ink">{t.emptyTitle}</p>
            <p className="mt-2 text-sm text-muted">{t.emptyText}</p>
            <Link
              href="/calendario"
              className="mt-4 inline-block text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.fullCalendar} →
            </Link>
          </div>
        ) : (
          <ShowTileGrid
            activeCategory={landing.category}
            freeLabel={t.free}
            locale={locale}
            shows={shows}
            showDay={landing.period !== 'hoy' && landing.period !== 'manana'}
          />
        )}

        <section className="mt-12 max-w-3xl">
          <h2 className="text-xl font-bold text-ink">{t.faqTitle}</h2>
          <dl className="mt-4 flex flex-col gap-5">
            {copy.questions.map(({ question, answer }) => (
              <div key={question}>
                <dt className="font-semibold text-ink">{question}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-body">{answer}</dd>
              </div>
            ))}
          </dl>
        </section>
      </Container>
    </main>
  );
}
