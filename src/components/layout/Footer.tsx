import Link from 'next/link';
import { Container } from '@/components/ui';
import { getDictionary, type Locale } from '@/i18n/config';
import { eventCategoryLabel } from '@/i18n/homeNav';
import { FEATURED_COMUNAS, comunaName } from '@/lib/comunas';
import {
  CATEGORY_LANDINGS,
  CHEAP_LANDING,
  FREE_LANDING,
  LANDING_PERIODS,
  landingPath,
} from '@/lib/landings';

export function Footer({ locale }: { locale: Locale }) {
  const t = getDictionary(locale).footer;
  const landings = getDictionary(locale).landings;
  const periodNames = landings.periodNames as Record<string, string>;
  const landingLinks = [
    ...LANDING_PERIODS.map((period) => ({
      href: landingPath({ period }),
      label: periodNames[period],
    })),
    { href: landingPath({ filter: FREE_LANDING }), label: landings.free },
    { href: landingPath({ filter: CHEAP_LANDING }), label: landings.cheap },
    ...CATEGORY_LANDINGS.map(({ slug, category }) => ({
      href: landingPath({ filter: slug }),
      label: eventCategoryLabel(locale, category),
    })),
    { href: '/lugares', label: getDictionary(locale).places.crumb },
    { href: '/artistas', label: getDictionary(locale).artists.crumb },
  ];

  return (
    <footer className="border-t border-neutral-800 bg-neutral-950 text-white/80">
      <Container>
        <div className="py-10">
          <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <p className="text-xl font-extrabold text-white">
                Donde<span className="text-coral">GO</span>
              </p>
              <p className="mt-2 text-sm text-white/70">{t.tagline}</p>
            </div>

            {/* On every page, so every page links to the landings: what is on
                today, this weekend, for free, and by kind. */}
            <div>
              <h3 className="text-sm font-semibold text-white">{t.panoramas}</h3>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {landingLinks.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-white/70 hover:text-white no-underline">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
              {/* The same for the comunas with the most going on; the rest are
                  reached from any one of these. */}
              <h3 className="mt-6 text-sm font-semibold text-white">{t.comunas}</h3>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {FEATURED_COMUNAS.map((slug) => (
                  <li key={slug}>
                    <Link
                      href={landingPath({ filter: slug })}
                      className="text-white/70 hover:text-white no-underline"
                    >
                      {comunaName(slug)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">{t.organize}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <Link
                    href="/organizer/events/new"
                    className="text-white/70 hover:text-white no-underline"
                  >
                    {t.createEvent}
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="text-white/70 hover:text-white no-underline">
                    {t.login}
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">{t.contact}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <a
                    href="mailto:info@dondego.cl"
                    className="text-white/70 hover:text-white no-underline"
                  >
                    info@dondego.cl
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 border-t border-white/15 pt-6">
            <p className="text-xs text-white/60">{t.copyright}</p>
          </div>
        </div>
      </Container>
    </footer>
  );
}
