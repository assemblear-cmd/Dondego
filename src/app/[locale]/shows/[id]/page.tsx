import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { Badge, buttonClasses, Card, Container, TitlePoster } from '@/components/ui';
import { getDictionary, type Locale } from '@/i18n/config';
import { localeAlternates, localePath } from '@/lib/seo';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { fill } from '@/i18n/fill';
import {
  getShowDetail,
  getUpcomingAtTheater,
  isEventCategory,
  type ShowDetail,
} from '@/lib/data/shows';
import { keepUntil } from '@/lib/data/cache';
import { getPlaceRef, getShowComuna } from '@/lib/data/places';
import { getArtist } from '@/lib/data/artists';
import { artistOf, artistPath, performerOf } from '@/lib/artists';
import { isShowOver } from '@/lib/data/showQuery';
import { placePath } from '@/lib/places';
import { EVENT_CATEGORY_EMOJI } from '@/lib/event-categories';
import { showDetailHref, sourceSiteName } from '@/lib/event-href';
import { showMetaDescription, showMetaTitle } from '@/lib/show-meta';
import { showIdFromSegment } from '@/lib/show-slug';
import { formatDate, formatShowDateTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import { breadcrumbJsonLd, showJsonLd } from '@/lib/structured-data';
import { listingBreadcrumbs } from '@/lib/landing-copy';
import { JsonLd } from '@/components/seo/JsonLd';
import { interestLabels } from '@/lib/analytics/interest';
import { EventViewed, TicketLink } from '@/components/analytics/EventInterest';

// The DondeGO page for a listing we aggregate.
//
// A tile used to open the ticketing site directly, which meant a reader
// decided whether to go out on the strength of a poster and four words. This
// page is the step in between: the artwork, when it starts, where, what it
// costs, what it is about — and only then the way out to the source, which is
// still where tickets are actually sold.

// Rendered once per language and served from the edge: the locale comes from
// the path segment, so nothing here reads a cookie.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

// Without this the line above did nothing: a route with a dynamic segment is
// only cached on demand once it declares what to build ahead of time, even
// when the answer is "nothing". Every visit to a listing was a fresh render.
export function generateStaticParams() {
  return [];
}

interface ShowPageProps {
  params: Promise<{ id: string; locale: Locale }>;
}

/**
 * The listing a path segment names.
 *
 * The segment is `<words>-<id>`, or the bare id that every link carried before
 * addresses had words in them. Null when there is no such listing — and when
 * the source withdrew it before it happened: that is not a finished event, it
 * is one that may never have taken place, and it has no page.
 */
async function resolveShow(segment: string): Promise<ShowDetail | null> {
  const show =
    (await getShowDetail(showIdFromSegment(segment))) ??
    // An id with a hyphen of its own is addressed bare (see showDetailHref).
    (segment.includes('-') ? await getShowDetail(segment) : null);
  if (!show) return null;
  if (!show.isActive && !isShowOver(show, new Date())) return null;
  return show;
}

export async function generateMetadata(props: ShowPageProps): Promise<Metadata> {
  const params = await props.params;
  const show = await resolveShow(params.id);
  if (!show) return { title: 'Evento' };

  const now = new Date();
  const context = {
    locale: params.locale,
    now,
    over: isShowOver(show, now),
    placeName: (await getPlaceRef(show))?.name,
  };
  const description = showMetaDescription(show, context);
  return {
    title: showMetaTitle(show, context),
    description,
    alternates: localeAlternates(showDetailHref(show), params.locale),
    openGraph: {
      title: show.title,
      description,
      url: localePath(showDetailHref(show), params.locale),
      type: 'article',
      images: show.imageUrl ? [show.imageUrl] : undefined,
    },
  };
}

/** When it runs: a single instant, or a run with an end date worth printing. */
function dateLine(show: ShowDetail, locale: string, tba: string): string {
  if (!show.startsAt) return tba;
  const start = formatShowDateTime(show.startsAt, locale);
  if (!show.endsAt || show.endsAt.getTime() <= show.startsAt.getTime()) return start;
  // A same-evening end time says nothing a reader needs; a run over several
  // days does, so only the closing date is added.
  const sameDay = formatDate(show.endsAt, locale) === formatDate(show.startsAt, locale);
  return sameDay ? start : `${start} → ${formatDate(show.endsAt, locale)}`;
}

export default async function ShowPage(props: ShowPageProps) {
  const params = await props.params;
  const show = await resolveShow(params.id);
  if (!show) notFound();

  // One address per listing. A bare id, a title the source has since changed,
  // someone's hand-edited link: each is sent on, permanently, to the current
  // spelling, so search engines fold them into a single page.
  const href = showDetailHref(show);
  if (`/shows/${params.id}` !== href) permanentRedirect(localePath(href, params.locale));

  // A show that is over keeps its page — people still arrive from search, and
  // a 404 tells them nothing — but it stops offering tickets and points at
  // what the same venue has next.
  const now = new Date();
  const over = isShowOver(show, now);
  // Until then the page offers tickets; from then on it must not.
  const ends = show.endsAt ?? show.startsAt;
  if (ends) await keepUntil(ends, now);
  const upcoming = over
    ? (await getUpcomingAtTheater(show.theaterId)).filter((next) => next.id !== show.id)
    : [];
  // Everything else on at the same place. Not offered once the show is over:
  // a venue known only from this listing may have no page left to open.
  const place = over ? null : await getPlaceRef(show);
  // Who it is billed under, and the page with all of their dates. The name is
  // read from the title and holds either way; the page exists only while the
  // artist has a date ahead, so it is looked up before it is linked.
  const billed = artistOf(show);
  const artist = billed && !over ? await getArtist(billed.slug) : null;

  const locale = params.locale;
  const t = getDictionary(locale).showDetail;
  const categories = show.categories.filter(isEventCategory);
  const site = sourceSiteName(show.sourceUrl);
  const priceLabel =
    formatPriceLabel(show.priceCents, show.currency, {
      freeLabel: t.free,
      fallbackText: show.priceText,
    }) || t.priceUnknown;
  // The hall, the house and the city, minus the repetitions the sources leave
  // behind (a venue field that is just the theater name again).
  const location = [show.venue, show.theater.name, show.city]
    .map((part) => part?.trim())
    .filter((part, index, parts): part is string => !!part && parts.indexOf(part) === index)
    .join(' · ');
  const structuredData = showJsonLd({ ...show, performer: performerOf(show) });
  const interest = interestLabels(show, await getShowComuna(show));

  return (
    <main className="min-h-screen bg-surface pb-16">
      {structuredData && <JsonLd data={structuredData} />}
      <JsonLd
        data={breadcrumbJsonLd(
          listingBreadcrumbs(locale, show.categories, { name: show.title, path: href })
        )}
      />
      <EventViewed key={show.id} labels={interest} />
      {/* Poster banner — the artwork is the reason a reader stopped here. */}
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-neutral-900 sm:aspect-[21/9]">
        {show.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={show.imageUrl}
            alt={show.title}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <TitlePoster title={show.title} />
        )}
      </div>

      <Container className="mt-8">
        <div className="grid gap-8 lg:grid-cols-3">
          <div className="flex flex-col gap-6 lg:col-span-2">
            {over && (
              <Card className="p-4">
                <p className="font-bold text-ink">{t.finished}</p>
                <p className="mt-1 text-sm leading-relaxed text-body">{t.finishedNote}</p>
              </Card>
            )}

            <div>
              {categories.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-2">
                  {categories.map((category) => (
                    <Badge key={category} tone="coral">
                      {EVENT_CATEGORY_EMOJI[category]} {eventCategoryLabel(locale, category)}
                    </Badge>
                  ))}
                </div>
              )}
              <h1 className="text-3xl font-extrabold leading-tight text-ink">{show.title}</h1>
            </div>

            <div className="flex flex-col gap-2 text-sm text-body">
              <div className="flex items-start gap-2">
                <span className="w-5 shrink-0 text-muted" aria-hidden>
                  🗓
                </span>
                <span>{dateLine(show, locale, t.tba)}</span>
              </div>
              {location && (
                <div className="flex items-start gap-2">
                  <span className="w-5 shrink-0 text-muted" aria-hidden>
                    📍
                  </span>
                  <span>
                    {location}
                    {place && (
                      <>
                        {' · '}
                        <Link
                          href={placePath(place.slug)}
                          className="font-semibold text-coral no-underline hover:underline"
                        >
                          {fill(getDictionary(locale).places.seeCartelera, { name: place.name })}
                        </Link>
                      </>
                    )}
                  </span>
                </div>
              )}
              {artist && (
                <div className="flex items-start gap-2">
                  <span className="w-5 shrink-0 text-muted" aria-hidden>
                    🎤
                  </span>
                  <Link
                    href={artistPath(artist.slug)}
                    className="font-semibold text-coral no-underline hover:underline"
                  >
                    {fill(getDictionary(locale).artists.seeDates, { name: artist.name })}
                  </Link>
                </div>
              )}
              {show.organizer?.name && (
                <div className="flex items-start gap-2">
                  <span className="w-5 shrink-0 text-muted" aria-hidden>
                    👤
                  </span>
                  <span>{fill(t.organizedBy, { name: show.organizer.name })}</span>
                </div>
              )}
            </div>

            {show.description?.trim() && (
              <div>
                <h2 className="mb-3 text-xl font-bold text-ink">{t.about}</h2>
                <p className="whitespace-pre-line leading-relaxed text-body">
                  {show.description.trim()}
                </p>
              </div>
            )}

            {upcoming.length > 0 && (
              <div>
                <h2 className="mb-3 text-xl font-bold text-ink">
                  {fill(t.moreAtVenue, { venue: show.theater.name })}
                </h2>
                <ul className="flex list-none flex-col gap-3 p-0">
                  {upcoming.map((next) => (
                    <li key={next.id}>
                      <Link
                        href={showDetailHref(next)}
                        className="font-semibold text-ink no-underline hover:text-coral hover:underline"
                      >
                        {next.title}
                      </Link>
                      {next.startsAt && (
                        <p className="text-sm text-muted">
                          {formatShowDateTime(next.startsAt, locale)}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <Link
              href="/calendario"
              className="text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.backToListings} →
            </Link>
          </div>

          <div className="flex flex-col gap-4 self-start lg:sticky lg:top-24">
            {over ? (
              // Nothing left to buy: the card says so, and its one action is
              // the way back to what is still on.
              <Card className="p-5">
                <p className="text-sm font-semibold uppercase tracking-wide text-muted">
                  {t.finished}
                </p>
                <Link
                  href="/calendario"
                  className={buttonClasses('primary', 'lg', 'mt-4 w-full rounded-full no-underline')}
                >
                  {t.seeUpcoming}
                </Link>
              </Card>
            ) : (
              // The way out to the source. It is the page's one action, so it
              // sits alone in its own card rather than among the metadata.
              <Card className="p-5">
                <p className="text-sm font-semibold uppercase tracking-wide text-muted">{t.price}</p>
                <p className="mt-1 text-2xl font-extrabold text-ink">{priceLabel}</p>

                {show.sourceUrl && (
                  <TicketLink
                    labels={interest}
                    href={show.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonClasses(
                      'primary',
                      'lg',
                      'mt-4 w-full rounded-full no-underline'
                    )}
                  >
                    {site ? fill(t.sourceCta, { site }) : t.sourceCtaGeneric}
                  </TicketLink>
                )}

                {site && (
                  <p className="mt-3 text-xs leading-relaxed text-muted">
                    {fill(t.sourceNote, { site })}
                  </p>
                )}
              </Card>
            )}
          </div>
        </div>
      </Container>
    </main>
  );
}
