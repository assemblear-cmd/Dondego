import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PanoramaLanding, landingMetadata } from '@/components/landings/PanoramaLanding';
import type { Locale } from '@/i18n/config';
import { resolveLanding } from '@/lib/landings';

// /hoy, /manana, /esta-semana, /gratis, /conciertos, /teatro, …
//
// One route for every single-segment landing (see src/lib/landings.ts for the
// list). It sits beside the site's named routes, which always win over a
// dynamic segment, so it only ever sees a path nothing else claimed — and
// anything that is not a landing is a 404, as it was before this file existed.
//
// It reads nothing from the request: the filter is the path. So each landing
// renders once per language and is served from the cache until it goes stale.
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

// Nothing is built ahead of time; an empty list is what lets Next cache each
// landing the first time it is asked for.
export function generateStaticParams() {
  return [];
}

type LandingPageProps = {
  params: Promise<{ locale: Locale; landing: string }>;
};

export async function generateMetadata(props: LandingPageProps): Promise<Metadata> {
  const params = await props.params;
  const landing = resolveLanding(params.landing);
  return landing ? landingMetadata(params.locale, landing) : {};
}

export default async function LandingPage(props: LandingPageProps) {
  const params = await props.params;
  const landing = resolveLanding(params.landing);
  if (!landing) notFound();

  return <PanoramaLanding locale={params.locale} landing={landing} />;
}
