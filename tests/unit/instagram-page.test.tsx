import { render, screen } from '@testing-library/react';

const db = vi.hoisted(() => ({
  instagramPost: { findMany: vi.fn() },
  telegramPost: { findFirst: vi.fn() },
  show: { findMany: vi.fn() },
  event: { findMany: vi.fn() },
}));
vi.mock('@/lib/prisma', () => ({ prisma: db }));

import InstagramPage from '@/app/[locale]/ig/page';
import { GET } from '@/app/[locale]/ig/[code]/route';
import { getInstagramPosts } from '@/lib/data/instagramPosts';

const HOUR = 3_600_000;
const fromNow = (hours: number) => new Date(Date.now() + hours * HOUR);

const show = (id: string, overrides = {}) => ({
  id,
  title: `Ano ${id}`,
  imageUrl: `https://example.test/${id}.jpg`,
  startsAt: fromNow(48),
  endsAt: null,
  isActive: true,
  ...overrides,
});
const post = (sourceId: string, source = 'show') => ({ source, sourceId, title: `Año ${sourceId}` });

beforeEach(() => {
  vi.resetAllMocks();
  db.show.findMany.mockResolvedValue([]);
  db.event.findMany.mockResolvedValue([]);
});

describe('getInstagramPosts', () => {
  it('keeps the order and the titles of the account', async () => {
    db.instagramPost.findMany.mockResolvedValue([post('b'), post('e1', 'event'), post('a')]);
    db.show.findMany.mockResolvedValue([show('a'), show('b')]);
    db.event.findMany.mockResolvedValue([
      {
        id: 'e1',
        title: 'Propio',
        coverImage: '',
        startsAt: fromNow(5),
        endsAt: fromNow(7),
        status: 'PUBLISHED',
        isPublished: true,
      },
    ]);
    const posts = await getInstagramPosts();
    expect(posts.map(({ title, href }) => [title, href])).toEqual([
      ['Año b', '/shows/ano-b-b'],
      ['Año e1', '/events/e1'],
      ['Año a', '/shows/ano-a-a'],
    ]);
  });

  it('leaves out what has no page to open, and lists nothing twice', async () => {
    db.instagramPost.findMany.mockResolvedValue([post('a'), post('a'), post('gone'), post('off')]);
    // Withdrawn before it took place: its page answers 404.
    db.show.findMany.mockResolvedValue([show('a'), show('off', { isActive: false })]);
    expect((await getInstagramPosts()).map(({ id }) => id)).toEqual(['a']);
  });
});

describe('/ig', () => {
  it('puts what is over below what is still to come', async () => {
    db.instagramPost.findMany.mockResolvedValue([post('past'), post('next')]);
    db.show.findMany.mockResolvedValue([
      show('past', { startsAt: fromNow(-30), isActive: false }),
      show('next'),
    ]);
    render(await InstagramPage({ params: Promise.resolve({ locale: 'es' }) }));

    const links = screen.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links).toEqual(['/shows/ano-next-next', '/calendario', '/shows/ano-past-past']);
    expect(screen.getByRole('heading', { name: 'Ya pasaron' })).toBeInTheDocument();
  });

  it('says so when there is nothing to show', async () => {
    db.instagramPost.findMany.mockResolvedValue([]);
    render(await InstagramPage({ params: Promise.resolve({ locale: 'es' }) }));
    expect(screen.getByText(/no hay publicaciones/)).toBeInTheDocument();
  });
});

describe('/ig/<code>', () => {
  const TAGS = '?utm_source=instagram&utm_medium=social&utm_campaign=post';
  const open = async (code: string, locale = 'es') => {
    const response = await GET(new Request('https://dondego.cl'), {
      params: Promise.resolve({ locale, code }),
    });
    return [response.status, response.headers.get('location')];
  };

  it('opens the event, however the code was typed', async () => {
    db.telegramPost.findFirst.mockResolvedValue(post('cmwuy7kdo0w'));
    db.show.findMany.mockResolvedValue([show('cmwuy7kdo0w')]);
    const path = `/shows/ano-cmwuy7kdo0w-cmwuy7kdo0w${TAGS}`;
    expect(await open('7KDO0W')).toEqual([307, path]);
    expect(await open('7kdo0w', 'en')).toEqual([307, `/en${path}`]);
    expect(db.telegramPost.findFirst.mock.calls[0][0].where).toEqual({
      sourceId: { endsWith: '7kdo0w' },
    });
  });

  it('leads to the list when the code names nothing', async () => {
    db.telegramPost.findFirst.mockResolvedValue(null);
    expect(await open('zzzzzz')).toEqual([307, `/ig${TAGS}`]);
    // Posted, but its listing is gone since.
    db.telegramPost.findFirst.mockResolvedValue(post('cmwuy7kdo0w'));
    expect(await open('7kdo0w')).toEqual([307, `/ig${TAGS}`]);
  });

  it('does not ask the database about something that is no code', async () => {
    expect(await open('hola')).toEqual([307, `/ig${TAGS}`]);
    expect(db.telegramPost.findFirst).not.toHaveBeenCalled();
  });
});
