import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { JsonLd } from '@/components/seo/JsonLd';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { artistPath } from '@/lib/artists';
import { getArtists } from '@/lib/data/artists';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';
import { HOME_CRUMB } from '@/lib/landing-copy';
import { absoluteUrl, localeAlternates } from '@/lib/seo';
import { breadcrumbJsonLd, itemListJsonLd } from '@/lib/structured-data';

// /artistas — everyone with a date coming up in Santiago. It is the way in to
// the artist pages for a reader, and the one page a crawler needs to reach all
// of them.
export const revalidate = LISTING_REVALIDATE_SECONDS;

type ArtistsPageProps = { params: { locale: Locale } };

export function generateMetadata({ params }: ArtistsPageProps): Metadata {
  const t = getDictionary(params.locale).artists;
  return {
    title: t.indexMetaTitle,
    description: t.indexDescription,
    alternates: localeAlternates('/artistas', params.locale),
  };
}

export default async function ArtistsPage({ params }: ArtistsPageProps) {
  const t = getDictionary(params.locale).artists;
  // Read by name here: with one or two dates each, "busiest first" is no order
  // a reader looking for someone can use.
  const artists = [...(await getArtists())].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const shows = artists.reduce((total, artist) => total + artist.shows.length, 0);

  return (
    <main className="min-h-screen bg-surface">
      <JsonLd
        data={itemListJsonLd(
          t.indexTitle,
          artists.map((artist) => ({
            name: artist.name,
            url: absoluteUrl(artistPath(artist.slug)),
          }))
        )}
      />
      <JsonLd data={breadcrumbJsonLd([HOME_CRUMB, { name: t.crumb, path: '/artistas' }])} />

      <div className="bg-card py-7">
        <Container size="wide">
          <h1 className="font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {t.indexTitle}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {fill(t.indexSubtitle, { artists: artists.length, shows })}
          </p>
        </Container>
      </div>

      <Container size="wide" className="py-6">
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {artists.map((artist) => (
            <li key={artist.slug} className="border-b border-ink/10 py-2.5">
              <Link
                href={artistPath(artist.slug)}
                className="flex items-baseline justify-between gap-3 text-ink no-underline hover:text-coral"
              >
                <span className="min-w-0 font-semibold">{artist.name}</span>
                <span className="shrink-0 text-sm text-muted">{artist.shows.length}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </main>
  );
}
