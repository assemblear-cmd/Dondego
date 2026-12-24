import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PanoramaLanding, landingMetadata } from '@/components/landings/PanoramaLanding';
import type { Locale } from '@/i18n/config';
import { resolveLanding } from '@/lib/landings';

// /gratis/hoy, /conciertos/fin-de-semana, /ninos/manana, …
//
// A filter and then a moment — in that order only, so each combination has one
// address. Cached the same way as the single-segment landings beside it (see
// ../page.tsx).
// LISTING_REVALIDATE_SECONDS, written out: Next reads this without running the file.
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

type LandingWhenPageProps = {
  params: Promise<{ locale: Locale; landing: string; when: string }>;
};

export async function generateMetadata(props: LandingWhenPageProps): Promise<Metadata> {
  const params = await props.params;
  const landing = resolveLanding(params.landing, params.when);
  return landing ? landingMetadata(params.locale, landing) : {};
}

export default async function LandingWhenPage(props: LandingWhenPageProps) {
  const params = await props.params;
  const landing = resolveLanding(params.landing, params.when);
  if (!landing) notFound();

  return <PanoramaLanding locale={params.locale} landing={landing} />;
}
