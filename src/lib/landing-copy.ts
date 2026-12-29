import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { comunaName } from '@/lib/comunas';
import {
  CATEGORY_LANDINGS,
  dateRangeLabel,
  landingPath,
  landingWindow,
  type Landing,
} from '@/lib/landings';
import type { Breadcrumb } from '@/lib/structured-data';

// The words on a landing page: its heading, its description for the search
// result, and the three questions under the listing. All of it is assembled
// from what the page actually holds — how many there are, which come first,
// how many are free — so the text can never promise more than the grid below
// it delivers.

export type LandingQuestion = { question: string; answer: string };

export type LandingCopy = {
  /** H1 and <title>: "Panoramas gratis en Santiago hoy, 17 de diciembre". */
  heading: string;
  description: string;
  questions: LandingQuestion[];
};

/** How many of the nearest titles the first answer names. */
const NAMED_TITLES = 3;

/** What the page lists, as a plural noun: "Panoramas", "Conciertos". */
export function landingSubject(locale: Locale, landing: Landing): string {
  const t = getDictionary(locale).landings;
  if (landing.category) {
    return (t.subjects as Record<string, string>)[landing.category] ?? t.subjectAll;
  }
  if (landing.free) return t.subjectFree;
  return landing.cheap ? t.subjectCheap : t.subjectAll;
}

/**
 * Where the page is about: the comuna on a comuna's landing, the city on every
 * other. A comuna is named on its own — "Panoramas en Providencia" — because
 * that is how it is searched for; nobody adds "Santiago" to it.
 */
export function landingPlace(landing: Landing): string {
  return landing.comuna ? comunaName(landing.comuna) : 'Santiago';
}

/** "hoy, 17 de diciembre" — or '' for a landing that is not about a moment. */
export function landingPeriodText(locale: Locale, landing: Landing, todayKey: string): string {
  if (!landing.period) return '';
  const t = getDictionary(locale).landings;
  const window = landingWindow(landing.period, todayKey);
  return fill((t.periods as Record<string, string>)[landing.period], {
    dates: dateRangeLabel(window.start, window.end, locale),
  });
}

export function landingHeading(locale: Locale, landing: Landing, todayKey: string): string {
  const t = getDictionary(locale).landings;
  const subject = landingSubject(locale, landing);
  const period = landingPeriodText(locale, landing, todayKey);
  const place = landingPlace(landing);
  return period
    ? fill(t.headingPeriod, { subject, place, period })
    : fill(t.heading, { subject, place });
}

export function landingCopy(
  locale: Locale,
  landing: Landing,
  todayKey: string,
  shows: readonly { title: string; isFree?: boolean }[]
): LandingCopy {
  const t = getDictionary(locale).landings;
  const heading = landingHeading(locale, landing, todayKey);
  const period = landingPeriodText(locale, landing, todayKey);
  // Mid-sentence, so without its capital — and only that one: "events in
  // English" keeps the other.
  const named = landingSubject(locale, landing);
  const subject = named.charAt(0).toLocaleLowerCase(locale) + named.slice(1);
  const count = shows.length;
  const free = shows.filter((show) => show.isFree).length;

  const questions: LandingQuestion[] = [
    {
      question: fill(t.faqWhatQ, {
        subject,
        place: landingPlace(landing),
        period: period ? ` ${period}` : '',
      }),
      answer:
        count > 0
          ? fill(t.faqWhatA, {
              count,
              titles: shows
                .slice(0, NAMED_TITLES)
                .map((show) => show.title.trim())
                .join('; '),
            })
          : t.faqWhatAEmpty,
    },
  ];
  // On the free listing the answer is the page itself.
  if (!landing.free && count > 0) {
    questions.push({
      question: t.faqFreeQ,
      answer: free > 0 ? fill(t.faqFreeA, { free, count }) : t.faqFreeANone,
    });
  }
  questions.push({ question: t.faqTicketsQ, answer: t.faqTicketsA });

  return {
    heading,
    description:
      count > 0 ? fill(t.description, { heading, count }) : fill(t.descriptionEmpty, { heading }),
    questions,
  };
}

/** Where every trail starts. The brand, since that is what a result shows. */
export const HOME_CRUMB: Breadcrumb = { name: 'DondeGO', path: '/' };

/**
 * A landing's place in the site. A filter narrowed to a moment sits under the
 * filter itself — /conciertos/hoy under /conciertos — and everything else
 * hangs directly off the homepage.
 */
export function landingBreadcrumbs(locale: Locale, landing: Landing, todayKey: string): Breadcrumb[] {
  const trail = [HOME_CRUMB];
  if (landing.filter && landing.period) {
    const parent: Landing = { ...landing, period: undefined };
    // A comuna's own page is known by the comuna's name; "Panoramas" alone
    // would say nothing about which of them this is.
    const name = parent.comuna ? landingPlace(parent) : landingSubject(locale, parent);
    trail.push({ name, path: landingPath(parent) });
  }
  trail.push({ name: landingHeading(locale, landing, todayKey), path: landingPath(landing) });
  return trail;
}

/**
 * A single listing's place in the site: under the landing of the first of its
 * categories that has one, or straight under the homepage when none does.
 */
export function listingBreadcrumbs(
  locale: Locale,
  categories: readonly string[],
  page: Breadcrumb
): Breadcrumb[] {
  const home = CATEGORY_LANDINGS.find(({ category }) => categories.includes(category));
  if (!home) return [HOME_CRUMB, page];
  const landing: Landing = { filter: home.slug, free: false, category: home.category };
  return [
    HOME_CRUMB,
    { name: landingSubject(locale, landing), path: landingPath(landing) },
    page,
  ];
}
