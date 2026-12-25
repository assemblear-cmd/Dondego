import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { JsonLd } from '@/components/seo/JsonLd';
import { ShowTileGrid } from '@/components/shows/ShowTileGrid';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { artistPath, dateOverAt } from '@/lib/artists';
import { getArtist, type ListedArtist } from '@/lib/data/artists';
import { keepUntil } from '@/lib/data/cache';
import { listedShowHref, sourceSiteName } from '@/lib/event-href';
import { formatShowDateTime } from '@/lib/format';
import { HOME_CRUMB } from '@/lib/landing-copy';
import { formatPriceLabel } from '@/lib/money';
import { splitVenue } from '@/lib/places';
import { absoluteUrl, localeAlternates, localePath } from '@/lib/seo';
import { breadcrumbJsonLd, faqJsonLd, itemListJsonLd } from '@/lib/structured-data';

// /artistas/<slug> — every date one artist has coming up in Santiago,
// whichever platform each was read from: the answer to "entradas <nombre>".
//
// The slug is the whole input, so the page renders once per language and is
// served from the cache like the other listings.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

type ArtistPageProps = { params: Promise<{ locale: Locale; slug: string }> };

type ArtistCopy = {
  heading: string;
  description: string;
  questions: { question: string; answer: string }[];
};

/**
 * What the page says about an artist, in words. Everything is drawn from the
 * listings themselves — the next date, where, who sells it, the lowest price —
 * so the answers a search engine quotes are the ones the page shows.
 */
function artistCopy(artist: ListedArtist, locale: Locale): ArtistCopy {
  const t = getDictionary(locale).artists;
  const { name, shows } = artist;
  const count = shows.length;
  const next = shows[0];
  // A date with no hour known is printed as the day alone, never a placeholder.
  const date = next.startsAt ? formatShowDateTime(next.startsAt, locale) : '';
  const venue = (next.venue && splitVenue(next.venue).name) || t.unknownVenue;

  const sites = shows
    .map((show) => sourceSiteName(show.sourceUrl))
    .filter((site, index, all): site is string => !!site && all.indexOf(site) === index);
  const prices = shows
    .map((show) => show.priceCents)
    .filter((price): price is number => price != null && price > 0);
  const cheapest = shows.find((show) => show.priceCents === Math.min(...prices));

  const questions = [
    ...(date
      ? [
          {
            question: fill(t.whenQuestion, { name }),
            answer: fill(count === 1 ? t.whenAnswerOne : t.whenAnswer, { name, date, venue, count }),
          },
        ]
      : []),
    {
      question: fill(t.ticketsQuestion, { name }),
      answer:
        sites.length > 0
          ? fill(t.ticketsAnswer, { sites: sites.join(', ') })
          : t.ticketsAnswerGeneric,
    },
    ...(cheapest
      ? [
          {
            question: fill(t.priceQuestion, { name }),
            answer: fill(t.priceAnswer, {
              name,
              price: formatPriceLabel(cheapest.priceCents, cheapest.currency),
            }),
          },
        ]
      : []),
  ];

  return {
    heading: fill(t.title, { name }),
    description: date
      ? fill(count === 1 ? t.descriptionOne : t.description, { name, count, date, venue })
      : fill(t.metaTitle, { name }),
    questions,
  };
}

export async function generateMetadata(props: ArtistPageProps): Promise<Metadata> {
  const params = await props.params;
  const artist = await getArtist(params.slug);
  if (!artist) return {};

  const title = fill(getDictionary(params.locale).artists.metaTitle, { name: artist.name });
  const { description } = artistCopy(artist, params.locale);
  const path = artistPath(artist.slug);
  const image = artist.shows.find((show) => show.imageUrl)?.imageUrl;
  return {
    title,
    description,
    alternates: localeAlternates(path, params.locale),
    openGraph: {
      title,
      description,
      url: localePath(path, params.locale),
      images: image ? [image] : undefined,
    },
  };
}

export default async function ArtistPage(props: ArtistPageProps) {
  const params = await props.params;
  const artist = await getArtist(params.slug);
  if (!artist) notFound();

  // The page names the next date and counts the rest, so it is kept only until
  // the first of them is over.
  const over = artist.shows.flatMap((show) => dateOverAt(show)?.getTime() ?? []);
  if (over.length > 0) await keepUntil(new Date(Math.min(...over)));

  const locale = params.locale;
  const t = getDictionary(locale).artists;
  const copy = artistCopy(artist, locale);
  const count = artist.shows.length;

  return (
    <main className="min-h-screen bg-surface">
      <JsonLd
        data={itemListJsonLd(
          copy.heading,
          artist.shows.map((show) => ({
            name: show.title,
            url: absoluteUrl(listedShowHref(show)),
          }))
        )}
      />
      <JsonLd data={faqJsonLd(copy.questions)} />
      <JsonLd
        data={breadcrumbJsonLd([
          HOME_CRUMB,
          { name: t.crumb, path: '/artistas' },
          { name: artist.name, path: artistPath(artist.slug) },
        ])}
      />

      <div className="bg-card py-7">
        <Container size="wide">
          <p className="text-sm font-bold uppercase tracking-wide text-coral">
            <Link href="/artistas" className="text-coral no-underline hover:underline">
              {t.crumb}
            </Link>
            {` · ${t.eyebrow}`}
          </p>
          <h1 className="mt-2 font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {copy.heading}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {count === 1 ? t.countOne : fill(t.count, { count })}
          </p>
        </Container>
      </div>

      <Container size="wide" className="py-6">
        <ShowTileGrid freeLabel={t.free} locale={locale} shows={artist.shows} showDay />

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

        <p className="mt-10 text-sm">
          <Link href="/artistas" className="font-semibold text-coral no-underline hover:underline">
            ← {t.allArtists}
          </Link>
        </p>
      </Container>
    </main>
  );
}
