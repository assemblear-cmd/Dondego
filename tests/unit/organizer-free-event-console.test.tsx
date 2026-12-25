import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// The organizer event console is a Server Component reading Prisma and the
// ledger directly, so those are the only things that need standing in for.
const db = vi.hoisted(() => ({
  eventFindUnique: vi.fn(),
  eventFinance: vi.fn(),
  eventHasHistory: vi.fn(async () => true),
  // The delete card reads the newest deletion request to decide between the
  // button and a "waiting on an admin" line.
  deletionFindFirst: vi.fn(async () => null),
}));

// No locale cookie, so the console renders in the default language (Spanish).
vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    event: { findUnique: db.eventFindUnique },
    eventDeletionRequest: { findFirst: db.deletionFindFirst },
  },
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'org-1', role: 'ORGANIZER' })),
}));
vi.mock('@/lib/finance/ledger', () => ({ eventFinance: db.eventFinance }));
vi.mock('@/lib/organizer/event-deletion', () => ({ eventHasHistory: db.eventHasHistory }));

import OrganizerEventPage from '@/app/[locale]/organizer/events/[id]/page';

const FINANCE = {
  soldTickets: 4,
  checkedInTickets: 1,
  grossClp: 0,
  commissionClp: 0,
  netClp: 0,
  paidOutClp: 0,
  availableClp: 0,
  isCompleted: false,
};

function stubEvent(isFree: boolean, status = 'PUBLISHED') {
  db.eventFindUnique.mockResolvedValue({
    id: 'evt-1',
    title: 'Lecture',
    shortDescription: 'Una charla corta',
    organizerId: 'org-1',
    status,
    isFree,
    startsAt: new Date('2026-08-20T13:00:00Z'),
    endsAt: new Date('2026-08-20T15:00:00Z'),
    address: 'Av. Providencia 1',
    city: 'Santiago',
    venueName: null,
    coverImage: 'https://example.com/poster.jpg',
    completedAt: null,
    moderationNotes: null,
    ticketTypes: [{ id: 'tt-1', sold: 4, quantity: 100 }],
  });
  db.eventFinance.mockResolvedValue(FINANCE);
}

// Every label and link that only makes sense when money can change hands.
const MONEY_UI = [
  'Ingresos / donaciones',
  'Neto del organizador',
  'Disponible para pago',
  '/organizer/events/evt-1/finance',
  'Finanzas',
];

// The actions only exist in the DOM once the menu is open, so the tests that
// care about them render the console for real and press the button.
async function openOptions() {
  render(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));
  fireEvent.click(screen.getByRole('button', { name: /Opciones/ }));
  return screen.getAllByRole('menuitem');
}

afterEach(cleanup);

describe('the organizer console for a free event', () => {
  it('keeps every way out of the event folded behind one Options menu', async () => {
    stubEvent(true, 'DRAFT');
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    // Closed, the console shows one button and no row of links.
    expect(html).toContain('Opciones');
    expect(html).not.toContain('href="#edit-event"');
    expect(html).not.toContain('/organizer/events/evt-1/tickets');
    expect(html).not.toContain('/organizer/scanner?eventId=evt-1');
  });

  it('unfolds Edit event, Tickets and Scanner access in that order', async () => {
    stubEvent(true, 'DRAFT');
    const links = await openOptions();

    expect(links.map((link) => link.textContent)).toEqual([
      'Editar evento',
      'Entradas',
      'Acceso al escáner',
      'Escáner',
      'Vista previa ↗',
    ]);
    expect(links[0]).toHaveAttribute('href', '#edit-event');
    expect(links[1]).toHaveAttribute('href', '/organizer/events/evt-1/tickets');
    expect(links[2]).toHaveAttribute('href', '/organizer/events/evt-1/access');
  });

  it('offers the visitor preview whether or not the event is published', async () => {
    stubEvent(true, 'DRAFT');
    let hrefs = (await openOptions()).map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/events/evt-1/preview');
    // Nothing links to the live page until there is one.
    expect(hrefs).not.toContain('/events/evt-1');

    cleanup();
    stubEvent(true, 'PUBLISHED');
    hrefs = (await openOptions()).map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/events/evt-1/preview');
    expect(hrefs).toContain('/events/evt-1');
  });

  it('shows no finance tab and no money figures', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    expect(html).toContain('Evento gratuito');
    for (const label of MONEY_UI) expect(html).not.toContain(label);

    cleanup();
    stubEvent(true);
    const links = await openOptions();
    const hrefs = links.map((link) => link.getAttribute('href'));
    expect(hrefs).toContain('/organizer/events/evt-1/tickets');
    expect(hrefs).toContain('/organizer/events/evt-1/access');
    expect(hrefs).not.toContain('/organizer/events/evt-1/finance');
  });

  it('keeps the event itself to poster, name, date, address and blurb', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    expect(html).toContain('Afiche de Lecture');
    expect(html).toContain('Av. Providencia 1, Santiago');
    expect(html).toContain('Una charla corta');
    // Counters live on the pages that own them, not mirrored on the console.
    expect(html).not.toContain('Entradas vendidas');
    expect(html).not.toContain('Validadas');
    expect(html).not.toContain('Promoción');
    expect(html).not.toContain('Tipos de entrada');
    expect(html).not.toContain('Activado');
    expect(html).not.toContain('Archivo del evento');
    expect(html).not.toContain('Se completa automáticamente');
    expect(html).not.toContain('La edición se bloquea');
  });

  it('leaves deletion at the bottom, under the event and the edit form', async () => {
    stubEvent(true, 'DRAFT');
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    const options = html.indexOf('Opciones');
    const poster = html.indexOf('Afiche de Lecture');
    const remove = html.indexOf('Solicitar eliminación');
    expect(options).toBeGreaterThan(-1);
    expect(poster).toBeGreaterThan(options);
    expect(remove).toBeGreaterThan(poster);
    // The delete warning only unfolds once the button is pressed.
    expect(html).not.toContain('un administrador debe aprobar la eliminación');
  });

  it('keeps paid-event amounts inside the Finance page', async () => {
    stubEvent(false);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    expect(html).toContain('Evento de pago');
    for (const label of MONEY_UI.slice(0, 3)) expect(html).not.toContain(label);

    cleanup();
    stubEvent(false);
    const links = await openOptions();
    expect(links.map((link) => link.getAttribute('href'))).toContain(
      '/organizer/events/evt-1/finance',
    );
    expect(links.map((link) => link.textContent)).toContain('Finanzas');
  });
});
