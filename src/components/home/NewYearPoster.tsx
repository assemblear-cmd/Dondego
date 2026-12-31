import Link from 'next/link';
import { Container } from '@/components/ui';
import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { keepUntil } from '@/lib/data/cache';
import { getNewYearShows } from '@/lib/data/shows';
import {
  isNewYearSeason,
  newYearNight,
  NEW_YEAR_PATH,
  NEW_YEAR_POSTER_MIN,
} from '@/lib/new-year';

/**
 * The New Year's Eve poster: Costanera Center under fireworks, and the way into
 * the page with everything on that night. It hangs from mid-December to noon on
 * the 1st and takes itself down, so nobody has to remember to.
 */
export async function NewYearPoster({ locale }: { locale: Locale }) {
  const now = new Date();
  if (!isNewYearSeason(now)) return null;

  const night = newYearNight(now);
  const shows = await getNewYearShows(night.eveKey);
  if (shows.length < NEW_YEAR_POSTER_MIN) return null;
  await keepUntil(night.end, now);

  const t = getDictionary(locale).newYear;

  return (
    <section className="pt-4" aria-labelledby="home-new-year-title">
      <Container size="wide">
        <Link
          href={NEW_YEAR_PATH}
          className="group relative block overflow-hidden rounded-lg bg-[#0b0828] no-underline ring-coral transition focus:outline-none focus-visible:ring-2"
        >
          {/* Two crops of one drawing, and a reader downloads only theirs: a
              background on an element that is `display:none` is never fetched.
              Phones get the tower under the words, wider screens beside them. */}
          <div
            aria-hidden
            className="absolute inset-0 bg-[url('/images/ano-nuevo/costanera-movil.webp')] bg-cover bg-[62%_100%] transition-transform duration-700 ease-out group-hover:scale-[1.03] sm:hidden"
          />
          <div
            aria-hidden
            className="absolute inset-0 hidden bg-[url('/images/ano-nuevo/costanera.webp')] bg-cover bg-[72%_8%] transition-transform duration-700 ease-out group-hover:scale-[1.03] sm:block"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-b from-[#0b0828]/80 via-transparent via-45% to-[#0b0828]/95 sm:bg-gradient-to-r sm:from-[#0b0828]/85 sm:via-[#0b0828]/35 sm:via-50% sm:to-transparent"
          />
          {/* On a phone the title sits above the tower and the rest below it, so
              nothing is written across the thing the poster is about. */}
          <div className="relative flex min-h-[31rem] flex-col items-start p-5 sm:min-h-[21rem] sm:max-w-[24rem] sm:justify-center sm:p-8 lg:min-h-[26rem] lg:max-w-[34rem] lg:p-12">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#FFCE78] sm:text-sm">
              {t.dates}
            </p>
            <h2
              id="home-new-year-title"
              className="mt-2 text-[2rem] font-extrabold leading-[1.05] text-white sm:text-4xl lg:text-6xl"
            >
              {t.title}
            </h2>
            <p className="mt-auto max-w-[22rem] text-sm leading-snug text-white/90 sm:mt-3 sm:text-base lg:max-w-[26rem] lg:text-lg">
              {fill(t.posterText, { year: night.year })}
            </p>
            <span className="mt-3 inline-flex rounded-full bg-coral px-5 py-2.5 text-sm font-bold text-white transition group-hover:brightness-110 sm:mt-6 sm:text-base">
              {fill(t.posterCta, { count: shows.length })} →
            </span>
          </div>
        </Link>
      </Container>
    </section>
  );
}
