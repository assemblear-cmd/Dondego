import { getDictionary, type Locale } from '@/i18n/config';
import { fill } from '@/i18n/fill';
import { dateRangeLabel, landingWindow, type Landing } from '@/lib/landings';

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
  return landing.free ? t.subjectFree : t.subjectAll;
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
  return period ? fill(t.headingPeriod, { subject, period }) : fill(t.heading, { subject });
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
  const subject = landingSubject(locale, landing).toLocaleLowerCase(locale);
  const count = shows.length;
  const free = shows.filter((show) => show.isFree).length;

  const questions: LandingQuestion[] = [
    {
      question: fill(t.faqWhatQ, { subject, period: period ? ` ${period}` : '' }),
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
