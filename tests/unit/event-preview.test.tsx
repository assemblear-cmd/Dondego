import { renderToStaticMarkup } from 'react-dom/server';

// "See draft": the organizer opens /events/[id]/preview and gets the page an
// outsider would get. Both the preview route and the public route are Server
// Components reading Prisma, so Prisma and the session are all that need
// standing in for.
const db = vi.hoisted(() => ({ eventFindUnique: vi.fn() }));
const session = vi.hoisted(() => ({ user: null as null | Record<string, unknown> }));

// No locale cookie, so everything renders in the default language (Spanish).
vi.mock('next/headers', () => ({ cookies: () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  },
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));
vi.mock('@/lib/prisma', () => ({ prisma: { event: { findUnique: db.eventFindUnique } } }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: vi.fn(async () => session.user) }));

import EventPreviewPage from '@/app/[locale]/events/[id]/preview/page';
import EventPage from '@/app/[locale]/events/[id]/page';

const OWNER = { id: 'org-1', name: 'Ana', email: 'ana@example.com', role: 'organizer' };

function stubEvent(status = 'DRAFT') {
  db.eventFindUnique.mockResolvedValue({
    id: 'evt-1',
    title: 'Noche de jazz',
    description: 'Cuarteto en vivo.',
    category: 'music',
    venue: 'Sala Azul',
    city: 'Santiago',
    address: 'Av. Providencia 1',
    startsAt: new Date('2026-09-10T23:00:00Z'),
    endsAt: new Date('2026-09-11T01:00:00Z'),
    coverImage: '',
    rules: null,
    status,
    isPublished: status === 'PUBLISHED',
    organizerId: 'org-1',
    organizer: { id: 'org-1', name: 'Ana' },
    organization: null,
    ticketTypes: [
      {
        id: 'tt-1',
        name: 'General',
        description: null,
        priceCents: 0,
        currency: 'CLP',
        quantity: 50,
        sold: 0,
        status: 'ACTIVE',
        perOrderLimit: null,
      },
    ],
  });
}

beforeEach(() => {
  session.user = OWNER;
  db.eventFindUnique.mockReset();
});

describe('the draft preview', () => {
  it('shows the visitor’s page, not the owner’s, for an unpublished event', async () => {
    stubEvent('DRAFT');
    const html = renderToStaticMarkup(await EventPreviewPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    // The bar says what this is and how to get back.
    expect(html).toContain('Vista previa');
    expect(html).toContain('Creado');
    expect(html).toContain('href="/organizer/events/evt-1"');
    // The event itself is drawn exactly as the public page draws it.
    expect(html).toContain('Noche de jazz');
    expect(html).toContain('Organizado por Ana');
    expect(html).toContain('Cuarteto en vivo.');
    // Owner shortcuts stay out of an outsider's view.
    expect(html).not.toContain('Entrar como organizador');
    expect(html).not.toContain('Generar entradas');
  });

  it('draws the buy widget without letting the organizer order from it', async () => {
    stubEvent('DRAFT');
    const html = renderToStaticMarkup(await EventPreviewPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    expect(html).toContain('Obtener entradas gratis');
    expect(html).toContain('pointer-events-none');
    expect(html).toContain('En la vista previa no se pueden pedir entradas.');
    // A guest's view: the owner's own details are not filled in for them.
    expect(html).not.toContain('ana@example.com');
  });

  it('is the outsider view even once the event is live', async () => {
    stubEvent('PUBLISHED');
    const html = renderToStaticMarkup(await EventPreviewPage({ params: Promise.resolve({ id: 'evt-1' }) }));

    expect(html).toContain('Publicado');
    expect(html).toContain('Obtener entradas gratis');
    expect(html).not.toContain('Generar entradas');
  });

  it('tells a stranger the draft does not exist', async () => {
    session.user = { id: 'someone-else', name: 'Beto', email: 'b@example.com', role: 'organizer' };
    stubEvent('DRAFT');

    await expect(EventPreviewPage({ params: Promise.resolve({ id: 'evt-1' }) })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('sends a signed-out visitor to log in first', async () => {
    session.user = null;
    stubEvent('DRAFT');

    await expect(EventPreviewPage({ params: Promise.resolve({ id: 'evt-1' }) })).rejects.toThrow(
      'NEXT_REDIRECT:/login?redirect=%2Fevents%2Fevt-1%2Fpreview'
    );
  });

  it('lets an admin look at someone else’s draft', async () => {
    session.user = { id: 'admin-1', name: 'Mod', email: 'mod@example.com', role: 'admin' };
    stubEvent('DRAFT');

    const html = renderToStaticMarkup(await EventPreviewPage({ params: Promise.resolve({ id: 'evt-1' }) }));
    expect(html).toContain('Noche de jazz');
  });

  it('keeps the draft itself off the public URL', async () => {
    stubEvent('DRAFT');

    await expect(EventPage({ params: Promise.resolve({ id: 'evt-1', locale: 'es' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
  });
});
