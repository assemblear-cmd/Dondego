// @vitest-environment node
import sharp from 'sharp';

import type { InstagramApi } from '@/lib/instagram/graph';
import type { PosterEvent } from '@/lib/poster/event';

const db = vi.hoisted(() => ({
  telegramPost: { findMany: vi.fn() },
  instagramPost: { findMany: vi.fn(), create: vi.fn() },
  storyDraft: { findMany: vi.fn() },
}));
const phone = vi.hoisted(() => ({
  queueStoryDraft: vi.fn(),
  settleStoryDrafts: vi.fn(),
  storyPhoneState: vi.fn(),
}));
const loadPosterEvent = vi.hoisted(() => vi.fn());
vi.mock('@/lib/prisma', () => ({ prisma: db }));
vi.mock('@/lib/poster/source', () => ({ loadPosterEvent }));
vi.mock('@/lib/instagram/story-phone', () => phone);

import { runInstagramPoster, type InstagramRunOptions } from '@/lib/instagram/poster';
import { StorritoError } from '@/lib/instagram/storrito';

const NOW = new Date('2026-08-20T16:00:00Z');

function channelPost(id: string, hoursAgo: number) {
  return {
    source: 'show',
    sourceId: id,
    title: id,
    startsAt: new Date('2026-08-22T01:15:00Z'),
    postedAt: new Date(NOW.getTime() - hoursAgo * 3_600_000),
  };
}

function event(id: string, overrides: Partial<PosterEvent> = {}): PosterEvent {
  return {
    source: 'show',
    id,
    title: `Evento ${id}`,
    venue: 'Sala',
    city: 'Santiago',
    startsAt: new Date('2026-08-22T01:15:00Z'),
    description: 'Una descripción.',
    imageUrl: `https://example.test/${id}.jpg`,
    ticketUrl: `https://example.test/events/${id}`,
    priceText: null,
    categories: ['concierto'],
    ...overrides,
  };
}

let api: { [K in keyof InstagramApi]: ReturnType<typeof vi.fn> };
let options: InstagramRunOptions;

beforeEach(async () => {
  vi.resetAllMocks();
  const poster = await sharp({
    create: { width: 80, height: 100, channels: 3, background: '#a33' },
  })
    .png()
    .toBuffer();

  db.telegramPost.findMany.mockResolvedValue([channelPost('new', 1), channelPost('old', 7)]);
  db.instagramPost.findMany.mockResolvedValue([]);
  db.storyDraft.findMany.mockResolvedValue([]);
  phone.storyPhoneState.mockResolvedValue('none');
  phone.settleStoryDrafts.mockResolvedValue({ settled: [], problems: [] });
  loadPosterEvent.mockImplementation(async (_source: string, id: string) => event(id));
  api = {
    accountId: vi.fn(async () => '17'),
    recentPosts: vi.fn(async () => []),
    recentStories: vi.fn(async () => []),
    prepare: vi.fn(async (_account: string, surface: string) => `container-${surface}`),
    publish: vi.fn(async () => undefined),
  };
  options = {
    now: NOW,
    config: { username: 'dondego_santiago', accessToken: 'TOKEN_EXAMPLE' },
    api: api as unknown as InstagramApi,
    download: vi.fn(async () => poster),
    readText: vi.fn(async () => []),
    host: vi.fn(async (files: { name: string }[]) => files.map(({ name }) => `https://host.test/${name}`)),
  };
});

describe('runInstagramPoster', () => {
  it('publishes the newest channel post to the feed and the story and records it', async () => {
    const result = await runInstagramPoster(options);

    expect(result).toMatchObject({ status: 'posted', posted: ['feed', 'story'], failed: false });
    expect(result.selected?.id).toBe('new');
    expect(api.prepare).toHaveBeenNthCalledWith(1, '17', 'feed', {
      imageUrl: 'https://host.test/feed.jpg',
      caption: result.caption,
      altText: 'Afiche de Evento new',
    });
    expect(api.publish.mock.calls).toEqual([
      ['17', 'container-feed'],
      ['17', 'container-story'],
    ]);
    expect(db.instagramPost.create).toHaveBeenCalledTimes(1);
    expect(db.instagramPost.create.mock.calls[0][0].data).toMatchObject({
      sourceId: 'new',
      account: 'dondego_santiago',
      surfaces: ['feed', 'story'],
    });
  });

  describe('with an event that was posted by hand', () => {
    const postedAt = new Date('2026-08-20T15:20:00Z');
    beforeEach(() => {
      api.recentPosts.mockResolvedValue([
        { caption: 'Hola\n\n👉 Entradas: https://example.test/events/new', postedAt },
      ]);
    });

    it('does not repeat it, and records it at the hour it went up', async () => {
      expect((await runInstagramPoster(options)).selected?.id).toBe('old');
      expect(db.instagramPost.create.mock.calls.map(([{ data }]) => data)).toMatchObject([
        { sourceId: 'new', surfaces: ['feed'], postedAt },
        { sourceId: 'old', surfaces: ['feed', 'story'] },
      ]);
    });

    it('records it even when there is a newer event to publish', async () => {
      db.telegramPost.findMany.mockResolvedValue([channelPost('newest', 0.5), channelPost('new', 1)]);
      expect((await runInstagramPoster(options)).selected?.id).toBe('newest');
      expect(db.instagramPost.create.mock.calls[0][0].data.sourceId).toBe('new');
    });

    it('records nothing on a rehearsal', async () => {
      const result = await runInstagramPoster({ ...options, mode: 'rehearse' });
      expect(result.selected?.id).toBe('old');
      expect(db.instagramPost.create).not.toHaveBeenCalled();
    });

    it('still sends its story when only the story is asked for', async () => {
      const result = await runInstagramPoster({ ...options, surfaces: ['story'] });
      expect(result).toMatchObject({ status: 'posted', posted: ['story'] });
      expect(result.selected?.id).toBe('new');
    });
  });

  it('ends cleanly when there is nothing left to carry over', async () => {
    db.instagramPost.findMany.mockResolvedValue([
      { source: 'show', sourceId: 'new' },
      { source: 'show', sourceId: 'old' },
    ]);
    expect(await runInstagramPoster(options)).toMatchObject({ status: 'skipped', failed: false });
    expect(api.publish).not.toHaveBeenCalled();
  });

  it('passes over an event that is gone or whose poster cannot be fetched', async () => {
    loadPosterEvent.mockImplementation(async (_source: string, id: string) =>
      id === 'new' ? event(id, { imageUrl: null }) : event(id)
    );
    const result = await runInstagramPoster(options);
    expect(result).toMatchObject({ status: 'posted', failed: false });
    expect(result.selected?.id).toBe('old');
    expect(result.warnings[0]).toContain('Evento new');

    loadPosterEvent.mockResolvedValue(null);
    expect((await runInstagramPoster(options)).status).toBe('skipped');
  });

  it('records nothing and sends no story when the feed post fails', async () => {
    api.publish.mockRejectedValueOnce(new Error('try later'));
    const result = await runInstagramPoster(options);
    expect(result).toMatchObject({ status: 'skipped', failed: true });
    expect(api.publish).toHaveBeenCalledTimes(1);
    expect(db.instagramPost.create).not.toHaveBeenCalled();
  });

  it('records the feed post when only the story fails, and says the run failed', async () => {
    api.publish.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('try later'));
    expect(await runInstagramPoster(options)).toMatchObject({
      status: 'posted',
      posted: ['feed'],
      failed: true,
    });
    expect(db.instagramPost.create.mock.calls[0][0].data.surfaces).toEqual(['feed']);
  });

  it('rehearses everything except making it public', async () => {
    expect(await runInstagramPoster({ ...options, mode: 'rehearse' })).toMatchObject({
      status: 'rehearsed',
      failed: false,
    });
    expect(api.prepare).toHaveBeenCalledTimes(2);
    expect(api.publish).not.toHaveBeenCalled();
    expect(db.instagramPost.create).not.toHaveBeenCalled();
  });

  it('has the story name an event its poster does not, and leaves the others alone', async () => {
    expect((await runInstagramPoster(options)).label).toEqual({
      title: 'Evento new',
      kind: 'Concierto',
    });

    options.readText = async () => ['EVENTO', 'NEW', 'viernes 21 · 21:15'];
    expect((await runInstagramPoster(options)).label).toBeNull();
  });

  it('names the event when the poster cannot be read, and still publishes', async () => {
    options.readText = async () => {
      throw new Error('not installed');
    };
    const result = await runInstagramPoster(options);
    expect(result).toMatchObject({ status: 'posted', failed: false, label: { title: 'Evento new' } });
    expect(result.warnings[0]).toContain('not installed');
  });

  it('does not read the poster when there is no story to make', async () => {
    await runInstagramPoster({ ...options, surfaces: ['feed'] });
    expect(options.readText).not.toHaveBeenCalled();
  });

  describe('with Storrito set up', () => {
    const publish = vi.fn();
    const draft = vi.fn();
    beforeEach(() => {
      publish.mockResolvedValue([]);
      draft.mockResolvedValue([]);
      options.storrito = { publish, draft };
    });

    it('sends the story there, linked straight to the seller', async () => {
      const result = await runInstagramPoster(options);
      expect(result).toMatchObject({
        status: 'posted',
        posted: ['feed', 'story'],
        sticker: 'https://example.test/events/new',
        failed: false,
      });
      expect(publish).toHaveBeenCalledWith('dondego_santiago', {
        imageUrl: 'https://host.test/story-link.jpg',
        link: { url: 'https://example.test/events/new', text: 'Entradas e información' },
        linkTop: expect.any(Number),
      });
      expect(api.publish.mock.calls).toEqual([['17', 'container-feed']]);
      expect(db.instagramPost.create.mock.calls[0][0].data.surfaces).toEqual(['feed', 'story']);
    });

    it('sends the plain story when Storrito did not post, and says the run failed', async () => {
      publish.mockRejectedValue(new StorritoError('signed out'));
      const result = await runInstagramPoster(options);
      expect(result).toMatchObject({ posted: ['feed', 'story'], sticker: null, failed: true });
      expect(phone.queueStoryDraft).not.toHaveBeenCalled();
      expect(result.warnings[0]).toContain('signed out');
      expect(api.prepare).toHaveBeenLastCalledWith(
        '17',
        'story',
        expect.objectContaining({ imageUrl: 'https://host.test/story.jpg' })
      );
    });

    it('does not send it twice when nobody knows whether it went up', async () => {
      publish.mockRejectedValue(new StorritoError('no answer', true));
      const result = await runInstagramPoster(options);
      expect(result).toMatchObject({ posted: ['feed'], failed: true });
      expect(result.warnings.join()).toContain('check the account');
      expect(api.publish.mock.calls).toEqual([['17', 'container-feed']]);
    });

    it('only leaves a draft on a rehearsal', async () => {
      const result = await runInstagramPoster({ ...options, mode: 'rehearse' });
      expect(result).toMatchObject({ status: 'rehearsed', failed: false });
      expect(draft).toHaveBeenCalledTimes(1);
      expect(publish).not.toHaveBeenCalled();
    });

    it('sends the plain story when the event has no link', async () => {
      loadPosterEvent.mockImplementation(async (_source: string, id: string) =>
        event(id, { ticketUrl: '' })
      );
      expect(await runInstagramPoster(options)).toMatchObject({
        posted: ['feed', 'story'],
        failed: false,
      });
      expect(publish).not.toHaveBeenCalled();
    });
  });

  describe('with a phone connected', () => {
    beforeEach(() => phone.storyPhoneState.mockResolvedValue('ready'));

    it('leaves the story for the phone and publishes only the feed post itself', async () => {
      const result = await runInstagramPoster(options);
      expect(result).toMatchObject({
        status: 'posted',
        posted: ['feed'],
        onPhone: true,
        sticker: 'https://example.test/events/new',
        failed: false,
      });
      expect(phone.queueStoryDraft.mock.calls).toEqual([
        [
          {
            source: 'show',
            sourceId: 'new',
            account: 'dondego_santiago',
            title: 'Evento new',
            startsAt: new Date('2026-08-22T01:15:00Z'),
            imageUrl: 'https://host.test/story-link.jpg',
            plainImageUrl: 'https://host.test/story.jpg',
            link: { url: 'https://example.test/events/new', text: 'Entradas e información' },
            linkTop: expect.any(Number),
            rehearsal: false,
          },
          NOW,
        ],
      ]);
      expect(api.publish.mock.calls).toEqual([['17', 'container-feed']]);
      expect(db.instagramPost.create.mock.calls[0][0].data.surfaces).toEqual(['feed']);
    });

    it('leaves nothing for the phone when the feed post fails', async () => {
      api.publish.mockRejectedValueOnce(new Error('try later'));
      await runInstagramPoster(options);
      expect(phone.queueStoryDraft).not.toHaveBeenCalled();
    });

    it('counts a story on its own way as carried over', async () => {
      const first = await runInstagramPoster({ ...options, surfaces: ['story'] });
      expect(first).toMatchObject({ status: 'queued', onPhone: true, failed: false });
      expect(db.instagramPost.create).not.toHaveBeenCalled();

      db.storyDraft.findMany.mockResolvedValue([{ source: 'show', sourceId: 'new' }]);
      const second = await runInstagramPoster({ ...options, surfaces: ['story'] });
      expect(second.selected?.id).toBe('old');
    });

    it('rehearses on the phone even when everything is already on the account', async () => {
      db.instagramPost.findMany.mockResolvedValue([
        { source: 'show', sourceId: 'new' },
        { source: 'show', sourceId: 'old' },
      ]);
      const result = await runInstagramPoster({ ...options, mode: 'rehearse' });
      expect(result).toMatchObject({ status: 'rehearsed', onPhone: true });
      expect(result.selected?.id).toBe('new');
      expect(phone.queueStoryDraft.mock.calls[0][0]).toMatchObject({ rehearsal: true });
      expect(phone.settleStoryDrafts).not.toHaveBeenCalled();
      expect(api.publish).not.toHaveBeenCalled();
    });

    it('gives up on a rehearsal when no event can be drawn', async () => {
      loadPosterEvent.mockResolvedValue(null);
      const result = await runInstagramPoster({ ...options, mode: 'rehearse' });
      expect(result.status).toBe('skipped');
    });

    it('sends the plain story when the event has no link', async () => {
      loadPosterEvent.mockImplementation(async (_source: string, id: string) =>
        event(id, { ticketUrl: '' })
      );
      expect(await runInstagramPoster(options)).toMatchObject({ posted: ['feed', 'story'] });
      expect(phone.queueStoryDraft).not.toHaveBeenCalled();
    });

    it('sends nothing a second way when the draft could not be stored', async () => {
      phone.queueStoryDraft.mockRejectedValue(new Error('no answer'));
      const result = await runInstagramPoster(options);
      expect(result).toMatchObject({ posted: ['feed'], onPhone: false, failed: true });
      expect(api.publish).toHaveBeenCalledTimes(1);
    });
  });

  it('sends the plain story and says so when the phone has gone silent', async () => {
    phone.storyPhoneState.mockResolvedValue('silent');
    const result = await runInstagramPoster(options);
    expect(result).toMatchObject({ posted: ['feed', 'story'], failed: true });
    expect(result.warnings[0]).toContain('has not called');
    expect(phone.queueStoryDraft).not.toHaveBeenCalled();
  });

  it('settles what the phone left behind, and fails the run when something went wrong', async () => {
    phone.settleStoryDrafts.mockImplementation(async ({ recentStories, publishPlain }) => {
      await recentStories();
      await publishPlain({ title: 'Anterior', plainImageUrl: 'https://host.test/before.jpg' });
      return { settled: ['one line'], problems: ['the phone got stuck'] };
    });
    const result = await runInstagramPoster(options);
    expect(api.recentStories).toHaveBeenCalledWith('17');
    expect(api.prepare).toHaveBeenNthCalledWith(1, '17', 'story', {
      imageUrl: 'https://host.test/before.jpg',
      caption: '',
      altText: 'Afiche de Anterior',
    });
    expect(result).toMatchObject({
      posted: ['feed', 'story'],
      settled: ['one line'],
      warnings: ['the phone got stuck'],
      failed: true,
    });
  });

  it('touches neither the account nor the hosting on a dry run', async () => {
    const result = await runInstagramPoster({ ...options, mode: 'dry-run' });
    expect(result.status).toBe('dry-run');
    expect(result.caption).toContain('Evento new');
    for (const call of Object.values(api)) expect(call).not.toHaveBeenCalled();
    expect(options.host).not.toHaveBeenCalled();
  });
});
