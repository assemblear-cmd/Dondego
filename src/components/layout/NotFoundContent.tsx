'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Container } from '@/components/ui/Container';

// What a reader gets when there is nothing at an address.
//
// Most of them did not mistype anything: they followed a search result or an
// assistant's link to an event that has come and gone. Next's own page says
// "404" on a white screen and offers no way on, so this one offers the pages
// that answer the question they arrived with.
//
// A client component for one reason: a not-found page is handed no params, and
// reading the language from a cookie on the server would make every page that
// can end in a 404 render per request. The words live here rather than in the
// dictionaries so the browser is not sent both of those for a dozen strings.

const COPY = {
  es: {
    title: 'Esta página ya no está',
    text: 'Puede que el evento haya pasado o que la dirección haya cambiado. Esto es lo que hay ahora en Santiago:',
    searchLabel: 'Buscar eventos',
    searchPlaceholder: 'Artista, obra o lugar',
    search: 'Buscar',
    links: [
      { href: '/hoy', label: 'Panoramas hoy' },
      { href: '/fin-de-semana', label: 'Este fin de semana' },
      { href: '/conciertos', label: 'Conciertos' },
      { href: '/teatro', label: 'Teatro' },
      { href: '/gratis', label: 'Gratis' },
      { href: '/lugares', label: 'Cartelera por lugar' },
      { href: '/calendario', label: 'Calendario completo' },
    ],
  },
  en: {
    title: 'This page is gone',
    text: 'The event may be over, or its address may have changed. Here is what is on in Santiago now:',
    searchLabel: 'Search events',
    searchPlaceholder: 'Artist, play or venue',
    search: 'Search',
    links: [
      { href: '/hoy', label: 'On today' },
      { href: '/fin-de-semana', label: 'This weekend' },
      { href: '/conciertos', label: 'Concerts' },
      { href: '/teatro', label: 'Theater' },
      { href: '/gratis', label: 'Free' },
      { href: '/lugares', label: "What's on by venue" },
      { href: '/calendario', label: 'Full calendar' },
    ],
  },
} as const;

export function NotFoundContent() {
  const params = useParams<{ locale?: string }>();
  const copy = params?.locale === 'en' ? COPY.en : COPY.es;

  return (
    <Container>
      <div className="mx-auto flex max-w-2xl flex-col items-start gap-5 py-16 sm:py-20">
        <h1 className="font-serif text-3xl font-bold leading-tight text-ink sm:text-4xl">
          {copy.title}
        </h1>
        <p className="text-body">{copy.text}</p>
        <form action="/events" method="get" role="search" className="flex w-full max-w-md gap-2">
          <input
            type="search"
            name="query"
            required
            aria-label={copy.searchLabel}
            placeholder={copy.searchPlaceholder}
            className="min-w-0 flex-1 rounded-full border border-ink/20 bg-card px-4 py-2.5 text-sm text-ink placeholder:text-muted focus:border-coral focus:outline-none"
          />
          <button
            type="submit"
            className="shrink-0 rounded-full bg-coral px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-coral-dark"
          >
            {copy.search}
          </button>
        </form>
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
          {copy.links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="inline-block rounded-full border border-ink/15 px-4 py-2 text-sm font-semibold text-ink no-underline transition-colors hover:border-coral hover:text-coral"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Container>
  );
}
