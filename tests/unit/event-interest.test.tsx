import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// What Analytics is told about an event, from the row in the database to the
// command in the tag container's queue: the page is rendered whole, because the
// labels are worked out in one place, carried through another and sent from a
// third.

const rows = vi.hoisted(() => [] as Record<string, unknown>[]);

vi.mock('@/lib/prisma', () => ({
  prisma: {
    show: {
      findMany: async () => rows,
      findUnique: async ({ where }: { where: { id: string } }) =>
        rows.find((row) => row.id === where.id) ?? null,
    },
    event: { findMany: async () => [] },
    theater: { findMany: async () => [] },
  },
}));
vi.mock('next/cache', () => ({
  revalidateTag: vi.fn(),
  unstable_cache: (load: unknown) => load,
}));

import ShowPage from '@/app/[locale]/shows/[id]/page';
import { showDetailHref } from '@/lib/event-href';

const DAY = 24 * 60 * 60 * 1000;

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cshow1',
    title: 'Los Mirlos',
    description: null,
    startsAt: new Date(Date.now() + 30 * DAY),
    endsAt: null,
    venue: 'Teatro Oriente - Providencia',
    category: 'Cumbia',
    categories: ['concierto', 'fiesta-y-vida-nocturna'],
    priceText: null,
    priceCents: 8000,
    currency: 'CLP',
    sourceUrl: 'https://seller.example/e/1',
    imageUrl: null,
    isActive: true,
    theaterId: 'puntoticket',
    theater: {
      name: 'PuntoTicket',
      slug: 'puntoticket',
      website: null,
      city: 'Santiago',
      categories: ['ticketera'],
    },
    ...overrides,
  };
}

const queue = () => (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer;
const sent = () => queue().map((command) => Array.from(command));

/** Opens an event's page the way a visitor does, and returns what was sent. */
async function open(overrides: Record<string, unknown> = {}) {
  const show = row(overrides);
  rows.push(show);
  const id = showDetailHref(show as { id: string; title: string }).replace('/shows/', '');
  const page = await ShowPage({ params: Promise.resolve({ id, locale: 'es' }) });
  return { ...render(page), page };
}

const labelsOf = async (overrides: Record<string, unknown>) => {
  await open(overrides);
  const { send_to: _to, ...labels } = sent()[0][2] as Record<string, string>;
  return labels;
};

beforeEach(() => {
  rows.length = 0;
  (window as unknown as { dataLayer: unknown[] }).dataLayer = [];
});
afterEach(cleanup);

const LABELS = {
  event_topic: 'concierto',
  event_comuna: 'providencia',
  event_price: 'menos-de-10000',
  send_to: 'G-3RJ5BB0CCD',
};

describe('what an event page reports', () => {
  it('says what the event is when its page is opened', async () => {
    await open();
    expect(sent()).toEqual([['event', 'event_view', LABELS]]);
    // The container reads a command only from an Arguments object.
    expect(Object.prototype.toString.call(queue()[0])).toBe('[object Arguments]');
  });

  it('reports a view once, however often the page is drawn', async () => {
    const { rerender, page } = await open();
    rerender(page);
    expect(sent()).toHaveLength(1);
  });

  it('says the same when the ticket link is followed, by either button', async () => {
    await open();
    const link = screen.getByRole('link', { name: /seller\.example/ });
    expect(link).toHaveAttribute('href', 'https://seller.example/e/1');
    expect(link).toHaveAttribute('target', '_blank');
    queue().length = 0;

    fireEvent.click(link);
    fireEvent(link, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
    // The right button opens a menu, not the link.
    fireEvent(link, new MouseEvent('auxclick', { bubbles: true, button: 2 }));
    expect(sent()).toEqual([
      ['event', 'event_ticket_click', LABELS],
      ['event', 'event_ticket_click', LABELS],
    ]);
  });

  // The property makes its own `ticket_click` out of a link that leaves an
  // event page, and counts it as a key event.
  it('leaves the name of the existing key event alone', async () => {
    await open();
    fireEvent.click(screen.getByRole('link', { name: /seller\.example/ }));
    expect(sent().map(([, name]) => name)).not.toContain('ticket_click');
  });

  it('works on a page with no tag container', async () => {
    delete (window as { dataLayer?: unknown }).dataLayer;
    await open();
    fireEvent.click(screen.getByRole('link', { name: /seller\.example/ }));
    expect(queue()).toBeUndefined();
  });

  it('still says what a finished event was, which has no tickets to click', async () => {
    await open({ startsAt: new Date(Date.now() - 30 * DAY) });
    expect(sent().map(([, name]) => name)).toEqual(['event_view']);
    expect(screen.queryByRole('link', { name: /seller\.example/ })).toBeNull();
  });
});

describe('the labels', () => {
  it.each([
    [{ priceCents: 0 }, 'gratis'],
    [{ priceCents: null, priceText: 'Entrada liberada' }, 'gratis'],
    [{ priceCents: 9_999 }, 'menos-de-10000'],
    [{ priceCents: 10_000 }, '10000-20000'],
    [{ priceCents: 20_000 }, '20000-50000'],
    [{ priceCents: 50_000 }, 'desde-50000'],
    [{ priceCents: null }, 'sin-dato'],
    [{ priceCents: 2500, currency: 'USD' }, 'sin-dato'],
  ])('puts %o under %s', async (price, band) => {
    expect((await labelsOf(price)).event_price).toBe(band);
  });

  it('finds the comuna in the listing, or in the venue it is at', async () => {
    expect((await labelsOf({ venue: 'Club X - Ñuñoa' })).event_comuna).toBe('nunoa');
    cleanup();
    rows.length = queue().length = 0;
    const own = { name: 'GAM', slug: 'gam', website: null, city: 'Santiago', categories: ['teatro'] };
    expect((await labelsOf({ venue: 'Sala A2', theater: own })).event_comuna).toBe('santiago-centro');
  });

  it('says so when a comuna or a topic is not known', async () => {
    expect(await labelsOf({ venue: 'Por confirmar', categories: [], category: null })).toMatchObject({
      event_comuna: 'sin-dato',
      event_topic: 'otros',
    });
  });
});
