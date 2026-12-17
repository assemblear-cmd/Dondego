import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Badge, buttonClasses, Card, Container, TitlePoster } from '@/components/ui';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';
import { getDictionary, type Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { fill } from '@/i18n/fill';
import { getShowDetail, isEventCategory, type ShowDetail } from '@/lib/data/shows';
import { EVENT_CATEGORY_EMOJI } from '@/lib/event-categories';
import { sourceSiteName } from '@/lib/event-href';
import { formatDate, formatShowDateTime } from '@/lib/format';
import { formatPriceLabel } from '@/lib/money';
import { showJsonLd } from '@/lib/structured-data';
import { JsonLd } from '@/components/seo/JsonLd';

// The DondeGO page for a listing we aggregate.
//
// A tile used to open the ticketing site directly, which meant a reader
// decided whether to go out on the strength of a poster and four words. This
// page is the step in between: the artwork, when it starts, where, what it
// costs, what it is about — and only then the way out to the source, which is
// still where tickets are actually sold.

// Rendered once per language and served from the edge: the locale comes from
// the path segment, so nothing here reads a cookie.
export const revalidate = LISTING_REVALIDATE_SECONDS;

// Without this the line above did nothing: a route with a dynamic segment is
// only cached on demand once it declares what to build ahead of time, even
// when the answer is "nothing". Every visit to a listing was a fresh render.
export function generateStaticParams() {
  return [];
}

interface ShowPageProps {
  params: { id: string; locale: Locale };
}

/** The first paragraph or so, for the meta description and social cards. */
function summarize(description: string | null): string | undefined {
  const text = description?.replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  return text.length > 200 ? `${text.slice(0, 197)}…` : text;
}

export async function generateMetadata({ params }: ShowPageProps): Promise<Metadata> {
  const show = await getShowDetail(params.id);
  if (!show) return { title: 'Evento' };

  const description = summarize(show.description);
  return {
    title: show.title,
    description,
    alternates: { canonical: `/shows/${show.id}` },
    openGraph: {
      title: show.title,
      description,
      url: `/shows/${show.id}`,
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

export default async function ShowPage({ params }: ShowPageProps) {
  const show = await getShowDetail(params.id);
  if (!show) notFound();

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
  const structuredData = showJsonLd(show);

  return (
    <main className="min-h-screen bg-surface pb-16">
      {structuredData && <JsonLd data={structuredData} />}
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
                  <span>{location}</span>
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

            <Link
              href="/calendario"
              className="text-sm font-semibold text-coral no-underline hover:underline"
            >
              {t.backToListings} →
            </Link>
          </div>

          {/* The way out to the source. It is the page's one action, so it sits
              alone in its own card rather than among the metadata. */}
          <div className="flex flex-col gap-4 self-start lg:sticky lg:top-24">
            <Card className="p-5">
              <p className="text-sm font-semibold uppercase tracking-wide text-muted">{t.price}</p>
              <p className="mt-1 text-2xl font-extrabold text-ink">{priceLabel}</p>

              {show.sourceUrl && (
                <a
                  href={show.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses('primary', 'lg', 'mt-4 w-full rounded-full no-underline')}
                >
                  {site ? fill(t.sourceCta, { site }) : t.sourceCtaGeneric}
                </a>
              )}

              {site && (
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  {fill(t.sourceNote, { site })}
                </p>
              )}
            </Card>
          </div>
        </div>
      </Container>
    </main>
  );
}
