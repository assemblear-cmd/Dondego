import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { PanoramaLanding, landingMetadata } from '@/components/landings/PanoramaLanding';
import type { Locale } from '@/i18n/config';
import { LISTING_REVALIDATE_SECONDS } from '@/lib/data/cache';
import { resolveLanding } from '@/lib/landings';

// /gratis/hoy, /conciertos/fin-de-semana, /ninos/manana, …
//
// A filter and then a moment — in that order only, so each combination has one
// address. Cached the same way as the single-segment landings beside it (see
// ../page.tsx).
export const revalidate = LISTING_REVALIDATE_SECONDS;

export function generateStaticParams() {
  return [];
}

type LandingWhenPageProps = {
  params: { locale: Locale; landing: string; when: string };
};

export async function generateMetadata({ params }: LandingWhenPageProps): Promise<Metadata> {
  const landing = resolveLanding(params.landing, params.when);
  return landing ? landingMetadata(params.locale, landing) : {};
}

export default function LandingWhenPage({ params }: LandingWhenPageProps) {
  const landing = resolveLanding(params.landing, params.when);
  if (!landing) notFound();

  return <PanoramaLanding locale={params.locale} landing={landing} />;
}
