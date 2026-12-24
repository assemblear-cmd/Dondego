import Link from 'next/link';
import type { Metadata } from 'next';
import { Container } from '@/components/ui';
import { JsonLd } from '@/components/seo/JsonLd';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { getPlaces } from '@/lib/data/places';
import { HOME_CRUMB } from '@/lib/landing-copy';
import { placePath } from '@/lib/places';
import { absoluteUrl, localeAlternates } from '@/lib/seo';
import { breadcrumbJsonLd, itemListJsonLd } from '@/lib/structured-data';

// /lugares — every place with something coming up, busiest first. It is the
// way in to the place pages for a reader, and the one page a crawler needs to
// reach all of them.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

type PlacesPageProps = { params: Promise<{ locale: Locale }> };

export async function generateMetadata(props: PlacesPageProps): Promise<Metadata> {
  const params = await props.params;
  const t = getDictionary(params.locale).places;
  return {
    title: t.indexMetaTitle,
    description: t.indexDescription,
    alternates: localeAlternates('/lugares', params.locale),
  };
}

export default async function PlacesPage(props: PlacesPageProps) {
  const params = await props.params;
  const t = getDictionary(params.locale).places;
  const places = await getPlaces();
  const shows = places.reduce((total, place) => total + place.shows.length, 0);

  return (
    <main className="min-h-screen bg-surface">
      <JsonLd
        data={itemListJsonLd(
          t.indexTitle,
          places.map((place) => ({ name: place.name, url: absoluteUrl(placePath(place.slug)) }))
        )}
      />
      <JsonLd data={breadcrumbJsonLd([HOME_CRUMB, { name: t.crumb, path: '/lugares' }])} />

      <div className="bg-card py-7">
        <Container size="wide">
          <h1 className="font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
            {t.indexTitle}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {fill(t.indexSubtitle, { places: places.length, shows })}
          </p>
        </Container>
      </div>

      <Container size="wide" className="py-6">
        <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {places.map((place) => (
            <li key={place.slug} className="border-b border-ink/10 py-2.5">
              <Link
                href={placePath(place.slug)}
                className="flex items-baseline justify-between gap-3 text-ink no-underline hover:text-coral"
              >
                <span className="min-w-0">
                  <span className="font-semibold">{place.name}</span>
                  {place.comuna && <span className="text-sm text-muted"> · {place.comuna}</span>}
                </span>
                <span className="shrink-0 text-sm text-muted">{place.shows.length}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Container>
    </main>
  );
}
