import { renderToStaticMarkup } from 'react-dom/server';

// The organizer event console is a Server Component reading Prisma and the
// ledger directly, so those are the only things that need standing in for.
const db = vi.hoisted(() => ({
  eventFindUnique: vi.fn(),
  eventFinance: vi.fn(),
  eventHasHistory: vi.fn(async () => true),
}));

// No locale cookie, so the console renders in the default language (Spanish).
vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/lib/prisma', () => ({
  prisma: { event: { findUnique: db.eventFindUnique } },
}));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({ id: 'org-1', role: 'ORGANIZER' })),
}));
vi.mock('@/lib/finance/ledger', () => ({ eventFinance: db.eventFinance }));
vi.mock('@/lib/organizer/event-deletion', () => ({ eventHasHistory: db.eventHasHistory }));

import OrganizerEventPage from '@/app/organizer/events/[id]/page';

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

describe('the organizer console for a free event', () => {
  it('opens with the app tab row and sends Edit event to its own page', async () => {
    stubEvent(true, 'DRAFT');
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    // The tabs come first, in the app's order, with Overview underlined.
    const overview = html.indexOf('Resumen');
    const tickets = html.indexOf('Entradas');
    const access = html.indexOf('Acceso al escáner');
    expect(overview).toBeGreaterThan(-1);
    expect(tickets).toBeGreaterThan(overview);
    expect(access).toBeGreaterThan(tickets);
    expect(html).toContain('aria-current="page"');

    // The form is a screen of its own, the way the app opens it.
    expect(html).toContain('href="/organizer/events/evt-1/edit"');
    expect(html).toContain('Editar evento');
    expect(html).not.toContain('href="#edit-event"');
  });

  it('shows no finance tab and no money figures', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    expect(html).toContain('Evento gratuito');
    for (const label of MONEY_UI) expect(html).not.toContain(label);
    // A free event still has an attendance side, and it stays — counted as
    // registrations rather than sales, the way the app labels it.
    expect(html).toContain('Inscripciones');
    expect(html).toContain('Validadas');
    expect(html).toContain('/organizer/events/evt-1/tickets');
    expect(html).toContain('/organizer/events/evt-1/access');
  });

  it('keeps only attendance stats and puts the actions below the tiles', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    const tiles = html.indexOf('Inscripciones');
    const scanner = html.indexOf('/organizer/scanner?eventId=evt-1');
    expect(tiles).toBeGreaterThan(-1);
    expect(scanner).toBeGreaterThan(tiles);
    // The event line leads with the app's square poster thumb.
    expect(html).toContain('aspect-square');
    expect(html).not.toContain('Promoción');
    expect(html).not.toContain('Tipos de entrada');
    expect(html).not.toContain('Activado');
    expect(html).not.toContain('Archivo del evento');
    expect(html).not.toContain('Se completa automáticamente');
    // Published, so the form is closed: the app's note takes the button's slot.
    expect(html).toContain('La edición se bloquea');
    expect(html).not.toContain('/organizer/events/evt-1/edit');
  });

  it('keeps paid-event amounts inside the Finance page', async () => {
    stubEvent(false);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    expect(html).toContain('Evento de pago');
    expect(html).toContain('/organizer/events/evt-1/finance');
    expect(html).toContain('Finanzas');
    for (const label of MONEY_UI.slice(0, 3)) expect(html).not.toContain(label);
  });
});
