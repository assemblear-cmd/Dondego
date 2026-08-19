import { renderToStaticMarkup } from 'react-dom/server';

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

describe('the organizer console for a free event', () => {
  it('puts Edit event in the same action row as Tickets and Scanner access', async () => {
    stubEvent(true, 'DRAFT');
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    const edit = html.indexOf('Editar evento');
    const tickets = html.indexOf('Entradas');
    const access = html.indexOf('Acceso al escáner');
    expect(edit).toBeGreaterThan(-1);
    expect(tickets).toBeGreaterThan(edit);
    expect(access).toBeGreaterThan(tickets);
    expect(html).toContain('href="#edit-event"');
  });

  it('offers the visitor preview whether or not the event is published', async () => {
    stubEvent(true, 'DRAFT');
    let html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));
    expect(html).toContain('href="/events/evt-1/preview"');
    expect(html).toContain('Vista previa');
    // Nothing links to the live page until there is one.
    expect(html).not.toContain('href="/events/evt-1"');

    stubEvent(true, 'PUBLISHED');
    html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));
    expect(html).toContain('href="/events/evt-1/preview"');
    expect(html).toContain('href="/events/evt-1"');
  });

  it('shows no finance tab and no money figures', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    expect(html).toContain('Evento gratuito');
    for (const label of MONEY_UI) expect(html).not.toContain(label);
    expect(html).toContain('/organizer/events/evt-1/tickets');
    expect(html).toContain('/organizer/events/evt-1/access');
  });

  it('keeps the event itself to poster, name, date, address and blurb', async () => {
    stubEvent(true);
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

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

  it('gathers every action, deletion included, in the row above the event', async () => {
    stubEvent(true, 'DRAFT');
    const html = renderToStaticMarkup(await OrganizerEventPage({ params: { id: 'evt-1' } }));

    const actions = html.indexOf('Editar evento');
    const scanner = html.indexOf('/organizer/scanner?eventId=evt-1');
    const poster = html.indexOf('Afiche de Lecture');
    expect(actions).toBeGreaterThan(-1);
    expect(scanner).toBeGreaterThan(actions);
    expect(poster).toBeGreaterThan(scanner);
    // The delete warning only unfolds once the button is pressed.
    expect(html).not.toContain('un administrador debe aprobar la eliminación');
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
