import { renderToStaticMarkup } from 'react-dom/server';

// The language a visitor picks is a cookie, and every server-rendered surface
// reads it through getLocale(). These tests stand in for the cookie and check
// that nothing on a shared surface is pinned to one language.
const cookie = vi.hoisted(() => ({ locale: undefined as string | undefined }));

vi.mock('next/headers', () => ({
  headers: () => new Headers(),
  cookies: () => ({
    get: (name: string) =>
      name === 'NEXT_LOCALE' && cookie.locale ? { name, value: cookie.locale } : undefined,
  }),
}));

import en from '@/i18n/dictionaries/en.json';
import es from '@/i18n/dictionaries/es.json';
import { EventCard } from '@/components/events/EventCard';
import { EventGrid } from '@/components/events/EventGrid';

function keyPaths(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, child]) =>
    keyPaths(child, prefix ? `${prefix}.${key}` : key)
  );
}

const event = {
  id: 'evt-1',
  title: 'Jazz en Bellavista',
  category: 'music',
  venue: 'Club Ámbar',
  city: 'Santiago',
  // 20:30 in Santiago (UTC-4), so a 24h clock reads "20:30" and a 12h one "8:30".
  startsAt: new Date('2026-08-17T00:30:00.000Z'),
  coverImage: null,
} as never;

// The locale is handed in rather than read from a cookie: the card takes it as
// a prop now, so the page that draws it can be generated per language.
function card(ticketTypes: unknown[] = [], locale: 'es' | 'en' = 'es') {
  return renderToStaticMarkup(
    EventCard({ event: { ...(event as object), ticketTypes }, locale } as never)
  );
}

describe('the dictionaries', () => {
  it('carry the same keys in both languages', () => {
    // A key that exists in only one language is a string that silently falls
    // back to the other one on screen.
    expect(keyPaths(es).sort()).toEqual(keyPaths(en).sort());
  });

  it('leave no string empty', () => {
    for (const dictionary of [en, es]) {
      const values = keyPaths(dictionary).map((path) =>
        path.split('.').reduce<never>((node, key) => (node as never as Record<string, never>)[key], dictionary as never)
      );
      for (const value of values) expect(String(value).trim()).not.toBe('');
    }
  });
});

describe('an event card', () => {
  beforeEach(() => {
    cookie.locale = undefined;
  });

  it('speaks Spanish to a visitor who chose Spanish', () => {
    const html = card([], 'es');

    expect(html).toContain('Gratis');
    expect(html).not.toContain('Free');
    // The clock follows the language too: Chile reads 24h, English AM/PM.
    expect(html).toContain('20:30');
    // The fixture stores the legacy "music" slug; the card now reads it through
    // the taxonomy, where it names a concierto.
    expect(html).toContain('Concierto');
  });

  it('speaks English to a visitor who chose English', () => {
    const html = card([], 'en');

    expect(html).toContain('Free');
    expect(html).not.toContain('Gratis');
    expect(html).toContain('8:30');
    expect(html).toContain('Concert');
  });

  it('prices the cheapest ticket in the chosen language', () => {
    const ticketTypes = [{ priceCents: 12000, currency: 'CLP' }];

    expect(card(ticketTypes, 'es')).toContain('Desde');
    expect(card(ticketTypes, 'en')).toContain('From');
  });

  it('draws the site default when the page is the Spanish one', () => {
    expect(card()).toContain('Gratis');
  });
});

describe('an empty event grid', () => {
  it('explains itself in the chosen language', () => {
    expect(renderToStaticMarkup(EventGrid({ events: [], locale: 'en' }))).toContain(
      en.events.emptyTitle
    );
    expect(renderToStaticMarkup(EventGrid({ events: [], locale: 'es' }))).toContain(
      es.events.emptyTitle
    );
  });
});

// Two pages a buyer lands on outside the main flow — the checkout result and
// the email confirmation link — were English-only, so they get their own guard.
vi.mock('@/lib/auth', () => ({ getCurrentUser: vi.fn(async () => null) }));
vi.mock('@/lib/authz', () => ({ claimIdentity: vi.fn(async () => null) }));
vi.mock('@/lib/payments/order-access', () => ({ canViewOrderResult: () => true }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    order: {
      findUnique: vi.fn(async () => ({
        id: 'ord-1',
        status: 'PAID',
        totalCents: 12000,
        currency: 'CLP',
        event: { id: 'evt-1', title: 'Jazz en Bellavista' },
        _count: { tickets: 2 },
      })),
    },
    user: { findUnique: vi.fn(async () => null), update: vi.fn() },
  },
}));

import CheckoutResultPage from '@/app/[locale]/checkout/result/page';
import VerifyEmailPage from '@/app/[locale]/verify-email/page';

describe('the checkout result', () => {
  it('confirms the order in the chosen language', async () => {
    cookie.locale = 'es';
    const spanish = renderToStaticMarkup(
      await CheckoutResultPage({ searchParams: Promise.resolve({ order: 'ord-1' }) })
    );
    expect(spanish).toContain(es.checkout.paidTitle);
    expect(spanish).toContain('2 entradas');
    expect(spanish).toContain(es.checkout.viewTickets);

    cookie.locale = 'en';
    const english = renderToStaticMarkup(
      await CheckoutResultPage({ searchParams: Promise.resolve({ order: 'ord-1' }) })
    );
    expect(english).toContain(en.checkout.paidTitle);
    expect(english).toContain('2 tickets');
  });
});

describe('the email confirmation page', () => {
  it('asks for the link in the chosen language', async () => {
    cookie.locale = 'es';
    expect(renderToStaticMarkup(await VerifyEmailPage({ searchParams: Promise.resolve({}) }))).toContain(
      es.verifyEmail.missingBody
    );

    cookie.locale = 'en';
    expect(renderToStaticMarkup(await VerifyEmailPage({ searchParams: Promise.resolve({}) }))).toContain(
      en.verifyEmail.missingBody
    );
  });
});
