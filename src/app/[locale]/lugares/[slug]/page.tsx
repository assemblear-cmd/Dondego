import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { JsonLd } from '@/components/seo/JsonLd';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { keepUntil } from '@/lib/data/cache';
import { getPlace, getPlaceShowsForDate, type ListedPlace } from '@/lib/data/places';
import type { ListedShow } from '@/lib/data/shows';
import { listedShowHref } from '@/lib/event-href';
import { formatDayShort } from '@/lib/format';
import { HOME_CRUMB } from '@/lib/landing-copy';
import { placePath } from '@/lib/places';
import { absoluteUrl, localeAlternates, localePath } from '@/lib/seo';
import { breadcrumbJsonLd, itemListJsonLd } from '@/lib/structured-data';
import { dateKeyRange, santiagoDateKey } from '@/lib/weekend';

// /lugares/<slug> — one venue's cartelera: everything it has coming up,
// whichever source each listing was read from.
//
// The slug is the whole input, so the page renders once per language and is
// served from the cache like the other listings.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

type PlacePageProps = { params: Promise<{ locale: Locale; slug: string }> };

/** How many listings the ItemList and the description draw on. */
const ITEM_LIST_LIMIT = 30;
const NAMED_TITLES = 3;

function description(place: ListedPlace, locale: Locale): string {
  const t = getDictionary(locale).places;
  if (place.shows.length === 0) return fill(t.descriptionEmpty, { name: place.name });
  return fill(t.description, {
    count: place.shows.length,
    name: place.name,
    titles: place.shows
      .slice(0, NAMED_TITLES)
      .map((show) => show.title.trim())
      .join('; '),
  });
}

/**
 * The answer to "¿qué hay hoy en …?", which is how most people search for a
 * venue: tonight's events by name, or a plain no and the next date there is.
 */
function todayLine(place: ListedPlace, today: ListedShow[], locale: Locale, now: Date): string {
  const t = getDictionary(locale).places;
  if (today.length > 0) {
    return fill(t.today, {
      name: place.name,
      titles: today
        .slice(0, NAMED_TITLES)
        .map((show) => show.title.trim())
        .join('; '),
    });
  }
  const next = place.shows.find((show) => show.startsAt && show.startsAt >= now);
  const none = fill(t.todayNone, { name: place.name });
  return next?.startsAt
    ? `${none} ${fill(t.next, {
        title: next.title.trim(),
        day: formatDayShort(next.startsAt, locale, now),
      })}`
    : none;
}

export async function generateMetadata(props: PlacePageProps): Promise<Metadata> {
  const params = await props.params;
  const place = await getPlace(params.slug);
  if (!place) return {};

  const title = fill(getDictionary(params.locale).places.metaTitle, { name: place.name });
  const path = placePath(place.slug);
  return {
    title,
    description: description(place, params.locale),
    alternates: localeAlternates(path, params.locale),
    openGraph: {
      title,
      description: description(place, params.locale),
      url: localePath(path, params.locale),
    },
    // A venue with nothing on keeps its address but is not a search result
    // worth showing; it indexes again the day its programme fills.
    ...(place.shows.length === 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function PlacePage(props: PlacePageProps) {
  const params = await props.params;
  const place = await getPlace(params.slug);
  if (!place) notFound();

  const locale = params.locale;
  const t = getDictionary(locale).places;
  const heading = fill(t.title, { name: place.name });
  const count = place.shows.length;
  const now = new Date();
  const todayKey = santiagoDateKey(now);
  // The page says what is on today, so it is kept for as long as today lasts.
  await keepUntil(dateKeyRange(todayKey).endExclusive, now);
  const today = await getPlaceShowsForDate(place.slug, todayKey);

  return (
    <main className="min-h-screen bg-surface">
      <JsonLd
        data={itemListJsonLd(
          heading,
          place.shows.slice(0, ITEM_LIST_LIMIT).map((show) => ({
            name: show.title,
            url: absoluteUrl(listedShowHref(show)),
          }))
        )}
      />
      <JsonLd
        data={breadcrumbJsonLd([
          HOME_CRUMB,
          { name: t.crumb, path: '/lugares' },
          { name: place.name, path: placePath(place.slug) },
        ])}
      />

      <div className="bg-card py-7">
        <Container size="wide">
          <p className="text-sm font-bold uppercase tracking-wide text-coral">
            <Link href="/lugares" className="text-coral no-underline hover:underline">
              {t.crumb}
            </Link>
            {place.comuna ? ` · ${place.comuna}` : ''}
          </p>
          <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {heading}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {count === 1 ? t.countOne : fill(t.count, { count })}
          </p>
          <p className="mt-2 text-sm font-semibold text-ink">{todayLine(place, today, locale, now)}</p>
          {place.website && (
            <a
              href={place.website}
              target="_blank"
              rel="noreferrer"
              className="mt-3 inline-block text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.officialSite} →
            </a>
          )}
        </Container>
      </div>

      <Container size="wide" className="py-6">
        {count === 0 ? (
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
          <ShowTileGrid freeLabel={t.free} locale={locale} shows={place.shows} showDay />
        )}

        <p className="mt-10 text-sm">
          <Link href="/lugares" className="font-semibold text-coral no-underline hover:underline">
            ← {t.allPlaces}
          </Link>
        </p>
      </Container>
    </main>
  );
}
