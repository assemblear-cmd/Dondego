import Link from 'next/link';
import { Container } from '@/components/ui';
import { Tile } from '@/components/shows/Tile';
import { CATEGORY_GLYPHS } from '@/components/shows/ShowTileGrid';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { getHomeNav } from '@/i18n/homeNav';
import { getCurrentUser } from '@/lib/auth';
import { hasDirectLink } from '@/lib/data/showQuery';
import {
  getUpcomingShows,
  getWeekendShows,
  isEventCategory,
  type WeekendShow,
} from '@/lib/data/shows';
import { formatTime } from '@/lib/format';
import { getLikedKeys, listedShowLikeKey } from '@/lib/likes';
import { formatPriceLabel } from '@/lib/money';
import { isNativeListedShow } from '@/lib/mobile/events';
import { weekendEventHref, weekendWindow } from '@/lib/weekend';

const BCP47: Record<string, string> = { es: 'es-CL', en: 'en-US' };

function weekendDayParts(iso: string, locale: string) {
  const date = new Date(`${iso}T12:00:00Z`);
  const tag = BCP47[locale] ?? 'es-CL';
  const strip = (s: string) => s.replace(/\.$/, '');

  return {
    day: new Intl.DateTimeFormat(tag, { day: 'numeric', timeZone: 'UTC' }).format(date),
    month: strip(new Intl.DateTimeFormat(tag, { month: 'short', timeZone: 'UTC' }).format(date)),
  };
}

/**
 * One weekend event beside the card. The same poster tile the mosaic uses, so
 * the row reads as one band rather than as a card with two strangers attached.
 */
function WeekendSideTile({
  show,
  locale,
  freeLabel,
  liked,
  signedIn,
  className,
}: {
  show: WeekendShow;
  locale: string;
  freeLabel: string;
  liked: boolean;
  signedIn: boolean;
  className?: string;
}) {
  const category = show.categories.find(isEventCategory) ?? 'otros';
  const priceLabel = formatPriceLabel(show.priceCents, show.currency, {
    freeLabel,
    fallbackText: show.priceText,
  });
  const timeLabel = show.startsAt ? formatTime(show.startsAt.toISOString(), locale) : null;
  const href = show.sourceUrl!;

  return (
    <Tile
      href={href}
      like={{ targetKey: listedShowLikeKey(show), liked, signedIn, locale }}
      external={href.startsWith('http')}
      className={className}
      title={show.title}
      meta={priceLabel || timeLabel}
      tooltip={[timeLabel, show.theater.name, show.venue].filter(Boolean).join(' · ')}
      imageUrl={show.imageUrl}
      blackPoster={isNativeListedShow(show)}
      seed={show.id}
      glyph={CATEGORY_GLYPHS[category]}
    />
  );
}

export async function WeekendFeature({ excludeIds = [] }: { excludeIds?: string[] } = {}) {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const t = getDictionary(locale).datePage;
  const weekend = weekendWindow();
  const weekendStart = weekendDayParts(weekend.start, locale);
  const weekendEnd = weekendDayParts(weekend.end, locale);
  // The tiles flanking the card are weekend events themselves — the block is
  // about the weekend, so its shoulders should be too. Two rules on top of
  // that: a listing without its own link cannot be a tile (it would drop the
  // reader on a venue homepage), and nothing already on the page qualifies —
  // the same poster twice on one screen is a wasted slot, not a reminder.
  const alreadyShown = new Set(excludeIds);
  const eligible = (shows: WeekendShow[]) =>
    shows.filter((show) => hasDirectLink(show) && !alreadyShown.has(show.id));

  let candidates = eligible(await getWeekendShows());
  if (candidates.length < 2) {
    // The mosaic picks from the same near-term events, so on a quiet weekend it
    // can claim every one of them. Top up from the upcoming listing rather than
    // leave the card with one shoulder or none: a later event still beats a
    // gap, and it is still an event the reader has not seen on this page.
    const seen = new Set(candidates.map((show) => show.id));
    candidates = [
      ...candidates,
      ...eligible(await getUpcomingShows()).filter((show) => !seen.has(show.id)),
    ];
  }
  const [leftShow, rightShow] = candidates.slice(0, 2);
  const user = await getCurrentUser();
  const likedKeys = await getLikedKeys(user?.id);

  return (
    <section className="pb-6 pt-3" aria-labelledby="home-weekend-title">
      {/* Wide, like the mosaic above it — a narrower container left a band of
          empty page on either side of the row. */}
      <Container size="wide">
        {/* Phones stack: the card first, its two events side by side under it.
            From lg the card gives up the full width and sits between them, and
            the events take enough of it to be posters rather than stamps. */}
        <div className="grid grid-cols-2 gap-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_minmax(0,1fr)]">
          {leftShow && (
            <WeekendSideTile
              show={leftShow}
              locale={locale}
              freeLabel={t.free}
              liked={likedKeys.has(listedShowLikeKey(leftShow))}
              signedIn={!!user}
              className="order-2 min-h-[11rem] sm:min-h-[13rem] lg:order-none lg:min-h-0"
            />
          )}

          <Link
            href={weekendEventHref()}
            className="group relative order-1 col-span-2 block min-h-[13rem] overflow-hidden rounded-lg bg-white no-underline ring-coral transition focus:outline-none focus-visible:ring-2 dark:bg-neutral-950 sm:min-h-[17rem] lg:order-none lg:col-span-1"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/this-weekend.jpg"
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover object-right-bottom dark:hidden"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/this-weekend-dark.png"
              alt=""
              loading="lazy"
              className="absolute inset-0 hidden h-full w-full object-cover object-right dark:block"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-white/95 via-white/70 to-white/10 dark:from-black/80 dark:via-black/45 dark:to-black/5" />
            <div className="absolute left-0 top-12 flex max-w-[12rem] flex-col items-start px-5 sm:inset-y-0 sm:top-auto sm:max-w-xl sm:justify-center sm:p-8">
              <h2
                id="home-weekend-title"
                className="text-[1.4rem] font-extrabold leading-[1.08] text-[#1E0A3C] dark:text-white max-[360px]:text-[1.28rem] sm:text-5xl sm:leading-tight lg:text-4xl xl:text-5xl"
              >
                {nav.weekendCardTitle}
              </h2>
              <p className="mt-4 flex items-start gap-3 text-[#1E0A3C] dark:text-white sm:gap-4">
                {[weekendStart, weekendEnd].map((day, index) => (
                  <span key={`${day.day}-${day.month}`} className="contents">
                    {index === 1 && (
                      <span className="mt-2 text-2xl font-extrabold leading-none text-muted dark:text-white/55 sm:mt-4 sm:text-3xl">
                        -
                      </span>
                    )}
                    <span className="flex flex-col items-center leading-none">
                      <span className="text-4xl font-extrabold leading-none text-coral sm:text-6xl lg:text-5xl xl:text-6xl">
                        {day.day}
                      </span>
                      <span className="mt-1 text-[11px] font-bold uppercase tracking-wide text-muted dark:text-white/70 sm:mt-2 sm:text-sm">
                        {day.month}
                      </span>
                    </span>
                  </span>
                ))}
              </p>
            </div>
          </Link>

          {rightShow && (
            <WeekendSideTile
              show={rightShow}
              locale={locale}
              freeLabel={t.free}
              liked={likedKeys.has(listedShowLikeKey(rightShow))}
              signedIn={!!user}
              className="order-3 min-h-[11rem] sm:min-h-[13rem] lg:order-none lg:min-h-0"
            />
          )}
        </div>
      </Container>
    </section>
  );
}
