import Link from 'next/link';
import { Container } from '@/components/ui';
import { Tile } from '@/components/shows/Tile';
import { CATEGORY_GLYPHS } from '@/components/shows/ShowTileGrid';
import { getDictionary } from '@/i18n/config';
import { getLocale } from '@/i18n/getLocale';
import { getHomeNav } from '@/i18n/homeNav';
import { hasDirectLink } from '@/lib/data/showQuery';
import {
  getUpcomingShows,
  getWeekendShows,
  isEventCategory,
  type ListedShow,
  type WeekendShow,
} from '@/lib/data/shows';
import { listedShowHref } from '@/lib/event-href';
import { formatShowTime } from '@/lib/format';
import { selectMosaicEvents } from '@/lib/mosaic';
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
  className,
}: {
  show: WeekendShow;
  locale: string;
  freeLabel: string;
  className?: string;
}) {
  const category = show.categories.find(isEventCategory) ?? 'otros';
  const priceLabel = formatPriceLabel(show.priceCents, show.currency, {
    freeLabel,
    fallbackText: show.priceText,
  });
  const timeLabel = show.startsAt ? formatShowTime(show.startsAt.toISOString(), locale) : null;

  return (
    <Tile
      href={listedShowHref(show)}
      className={className}
      title={show.title}
      meta={priceLabel || timeLabel}
      organizer={show.organizer?.name}
      tooltip={[timeLabel, show.organizer?.name, show.venue].filter(Boolean).join(' · ')}
      imageUrl={show.imageUrl}
      blackPoster={isNativeListedShow(show)}
      seed={show.id}
      glyph={CATEGORY_GLYPHS[category]}
    />
  );
}

export async function WeekendFeature({ taken = [] }: { taken?: ListedShow[] } = {}) {
  const locale = getLocale();
  const nav = getHomeNav(locale);
  const t = getDictionary(locale).datePage;
  const weekend = weekendWindow();
  const weekendStart = weekendDayParts(weekend.start, locale);
  const weekendEnd = weekendDayParts(weekend.end, locale);
  // The tiles flanking the card are weekend events themselves — the block is
  // about the weekend, so its shoulders should be too. One rule on top of that:
  // a listing without its own link cannot be a tile, since it would drop the
  // reader on a venue homepage.
  const eligible = (shows: WeekendShow[]) => shows.filter(hasDirectLink);

  // `taken` carries what the mosaic already spent, so the shoulders continue
  // the page's rule rather than restarting it: different events, and different
  // categories while the listings still have them.
  const weekendShows = eligible(await getWeekendShows());
  let picks = selectMosaicEvents(weekendShows, { limit: 2, taken });
  if (picks.length < 2) {
    // The mosaic picks from the same near-term events, so on a quiet weekend it
    // can claim every one of them. Top up from the upcoming listing rather than
    // leave the card with one shoulder or none: a later event still beats a
    // gap, and it is still an event the reader has not seen on this page.
    picks = selectMosaicEvents([...weekendShows, ...eligible(await getUpcomingShows())], {
      limit: 2,
      taken,
    });
  }
  const [leftShow, rightShow] = picks;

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
              className="order-2 min-h-[11rem] sm:min-h-[13rem] lg:order-none lg:min-h-0"
            />
          )}

          <Link
            href={weekendEventHref()}
            className="group relative order-1 col-span-2 block min-h-[13rem] overflow-hidden rounded-lg bg-white no-underline ring-coral transition focus:outline-none focus-visible:ring-2 dark:bg-neutral-950 sm:min-h-[17rem] lg:order-none lg:col-span-1"
          >
            {/* The artwork is decorative, and the two variants are mutually
                exclusive. As CSS backgrounds on elements that are `display:none`
                in the other theme they are never fetched, so a reader downloads
                one of them instead of both — a pair of `<img>` tags downloaded
                the hidden one too, because `display:none` does not stop an
                `<img src>` from loading.

                The switch is the `dark` class, not a `prefers-color-scheme`
                media query: that class is what actually decides the theme here
                (see the init script in layout.tsx), where a saved choice wins
                and a phone starts dark whatever the OS reports. A media query
                would put the light artwork on a dark card for every phone with
                a light system theme. */}
            <div
              aria-hidden
              className="absolute inset-0 bg-[url('/images/this-weekend.webp')] bg-cover bg-right-bottom dark:hidden"
            />
            <div
              aria-hidden
              className="absolute inset-0 hidden bg-[url('/images/this-weekend-dark.webp')] bg-cover bg-right dark:block"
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
              className="order-3 min-h-[11rem] sm:min-h-[13rem] lg:order-none lg:min-h-0"
            />
          )}
        </div>
      </Container>
    </section>
  );
}
