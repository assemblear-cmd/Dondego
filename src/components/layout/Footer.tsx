import Link from 'next/link';
import { Container } from '@/components/ui';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';

export function Footer() {
  const t = getDictionary(getLocale()).footer;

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

            <div>
              <h3 className="text-sm font-semibold text-white">{t.discover}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li>
                  <Link href="/events" className="text-white/70 hover:text-white no-underline">
                    {t.browseEvents}
                  </Link>
                </li>
                <li>
                  <Link href="/events" className="text-white/70 hover:text-white no-underline">
                    {t.categories}
                  </Link>
                </li>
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
              <h3 className="text-sm font-semibold text-white">{t.about}</h3>
              <ul className="mt-3 space-y-2 text-sm">
                <li className="text-white/70">{t.aboutText}</li>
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
