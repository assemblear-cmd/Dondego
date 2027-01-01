// @vitest-environment node
//
// The queue of stories between the poster and the phone, against a real
// Postgres: what matters here is which of two parties gets a draft, and only
// the database can answer that. Needs an empty, migrated database:
//
//   LOCAL_TEST_DATABASE_URL=postgresql://…@localhost:5433/<empty db> \
//     npx vitest run tests/unit/story-phone-postgres.test.ts
import type { PrismaClient } from '@prisma/client';

const url = process.env.LOCAL_TEST_DATABASE_URL;
const isLocal = url ? ['localhost', '127.0.0.1'].includes(new URL(url).hostname) : false;

const NOW = new Date('2027-01-02T05:20:00Z');
const after = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe.skipIf(!isLocal)('stories left for the phone, on a real Postgres', () => {
  let phone: typeof import('@/lib/instagram/story-phone');
  let prisma: PrismaClient;
  const savedUrl = process.env.DATABASE_URL;
  const recentStories = vi.fn<() => Promise<Date[]>>();
  const publishPlain = vi.fn<(draft: { title: string; plainImageUrl: string }) => Promise<void>>();

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    vi.resetModules();
    phone = await import('@/lib/instagram/story-phone');
    ({ prisma } = await import('@/lib/prisma'));
  });
  afterAll(async () => {
    await prisma.$disconnect();
    process.env.DATABASE_URL = savedUrl;
  });
  beforeEach(async () => {
    vi.resetAllMocks();
    recentStories.mockResolvedValue([]);
    publishPlain.mockResolvedValue(undefined);
    await prisma.storyDraft.deleteMany({ where: {} });
    await prisma.storyPhone.deleteMany({ where: {} });
    await prisma.instagramPost.deleteMany({ where: {} });
  });

  async function queue(overrides: Partial<import('@/lib/instagram/story-phone').NewStoryDraft> = {}) {
    await phone.queueStoryDraft(
      {
        source: 'show',
        sourceId: 'one',
        account: 'dondego_santiago',
        title: 'El Cascanueces',
        startsAt: after(60 * 48),
        imageUrl: 'https://host.test/story-link.jpg',
        plainImageUrl: 'https://host.test/story.jpg',
        link: { url: 'https://seller.test/one', text: 'Entradas' },
        linkTop: 1500,
        rehearsal: false,
        ...overrides,
      },
      NOW
    );
    // The column defaults to the real clock, which these tests do not run on.
    await prisma.storyDraft.updateMany({ where: {}, data: { createdAt: NOW } });
  }
  const settle = (now: Date) => phone.settleStoryDrafts({ now, recentStories, publishPlain });
  const only = () => prisma.storyDraft.findFirstOrThrow();

  it('knows the connected phone by its key, and only the last one connected', async () => {
    expect(await phone.storyPhoneState(NOW)).toBe('none');
    const first = await phone.connectStoryPhone(NOW);
    expect(await phone.storyPhoneState(NOW)).toBe('silent');
    expect(await phone.isStoryPhone(`Bearer ${first}`, NOW)).toBe(true);
    expect(await phone.storyPhoneState(after(23 * 60))).toBe('ready');
    expect(await phone.storyPhoneState(after(25 * 60))).toBe('silent');

    const second = await phone.connectStoryPhone(NOW);
    expect(await phone.isStoryPhone(`Bearer ${first}`, NOW)).toBe(false);
    expect(await phone.isStoryPhone(`Bearer ${second}`, NOW)).toBe(true);
    for (const wrong of [null, '', 'Bearer ', second, `Bearer ${second}x`, `Basic ${second}`]) {
      expect(await phone.isStoryPhone(wrong, NOW)).toBe(false);
    }
    expect(JSON.stringify(await prisma.storyPhone.findMany())).not.toContain(second);

    await phone.disconnectStoryPhone(NOW);
    expect(await phone.isStoryPhone(`Bearer ${second}`, NOW)).toBe(false);
  });

  it('hands a draft to one caller only, and again once that one went quiet', async () => {
    await queue();
    const taken = await Promise.all([1, 2, 3].map(() => phone.claimStoryDraft(NOW)));
    expect(taken.filter(Boolean)).toHaveLength(1);
    expect(taken.find(Boolean)).toMatchObject({
      title: 'El Cascanueces',
      link: { url: 'https://seller.test/one', text: 'Entradas' },
      linkTop: 1500,
      rehearsal: false,
    });
    expect(await phone.countStoryDrafts(after(1))).toBe(0);
    expect(await phone.claimStoryDraft(after(6))).not.toBeNull();
    // Twice is enough.
    expect(await phone.claimStoryDraft(after(12))).toBeNull();
  });

  it('offers nothing that is late or whose event has begun', async () => {
    await queue();
    expect(await phone.claimStoryDraft(after(8 * 60))).toBeNull();
    await queue({ startsAt: after(10) });
    await prisma.storyDraft.deleteMany({ where: { startsAt: after(60 * 48) } });
    expect(await phone.claimStoryDraft(after(11))).toBeNull();
  });

  it('records a story the phone shared once it is on the account', async () => {
    await prisma.instagramPost.create({
      data: { source: 'show', sourceId: 'one', account: 'dondego_santiago', title: 'x', surfaces: ['feed'] },
    });
    await queue();
    const draft = await phone.claimStoryDraft(NOW);
    expect(await phone.reportStoryDraft(draft!.id, { result: 'sharing' }, after(1))).toBe(true);
    expect(await phone.claimStoryDraft(after(10))).toBeNull();

    recentStories.mockResolvedValue([after(-300), after(1.5)]);
    expect(await settle(after(480))).toEqual({
      settled: ['"El Cascanueces" was posted by the phone'],
      problems: [],
    });
    expect(publishPlain).not.toHaveBeenCalled();
    expect(await only()).toMatchObject({ status: 'posted', postedBy: 'phone' });
    expect((await prisma.instagramPost.findFirstOrThrow()).surfaces).toEqual(['feed', 'story']);
    expect(await settle(after(500))).toEqual({ settled: [], problems: [] });
  });

  it('sends the plain story when the one the phone shared never arrived', async () => {
    await queue();
    const draft = await phone.claimStoryDraft(NOW);
    await phone.reportStoryDraft(draft!.id, { result: 'sharing' }, after(1));
    recentStories.mockResolvedValue([after(-300)]);

    // It may still be uploading.
    expect(await settle(after(5))).toEqual({ settled: [], problems: [] });
    const { problems } = await settle(after(20));
    expect(problems[0]).toContain('not on the account');
    expect(publishPlain).toHaveBeenCalledTimes(1);
    expect(publishPlain.mock.calls[0][0].plainImageUrl).toBe('https://host.test/story.jpg');
  });

  it('waits for a locked phone, then sends the plain story without calling it a fault', async () => {
    await queue();
    expect(await settle(after(60))).toEqual({ settled: [], problems: [] });
    expect(publishPlain).not.toHaveBeenCalled();

    const { settled, problems } = await settle(after(8 * 60 + 5));
    expect(problems).toEqual([]);
    expect(settled[0]).toContain('without a sticker');
    expect(await only()).toMatchObject({ status: 'posted', postedBy: 'api' });
    expect((await prisma.instagramPost.findFirstOrThrow()).surfaces).toEqual(['story']);
    await settle(after(9 * 60));
    expect(publishPlain).toHaveBeenCalledTimes(1);
  });

  it('does not wait once the phone has failed twice, and says what stopped it', async () => {
    await queue();
    for (const minute of [0, 20]) {
      const draft = await phone.claimStoryDraft(after(minute));
      // At work: not the poster's to take.
      expect(await settle(after(minute + 1))).toEqual({ settled: [], problems: [] });
      const failed = { result: 'failed', error: 'no "Stickers"', screen: 'Text | Draw' } as const;
      expect(await phone.reportStoryDraft(draft!.id, failed, after(minute + 2))).toBe(true);
    }
    expect(await only()).toMatchObject({ screen: 'Text | Draw' });
    const { problems } = await settle(after(30));
    expect(problems).toEqual(['The phone could not post "El Cascanueces": no "Stickers"']);
    expect(publishPlain).toHaveBeenCalledTimes(1);
  });

  it('refuses a share that comes after the poster took the draft back', async () => {
    await queue();
    const draft = await phone.claimStoryDraft(after(8 * 60 - 1));
    await settle(after(8 * 60 + 10));
    expect(publishPlain).toHaveBeenCalledTimes(1);
    expect(
      await phone.reportStoryDraft(draft!.id, { result: 'sharing' }, after(8 * 60 + 10))
    ).toBe(false);
  });

  it('never lets a rehearsal be shared or sent', async () => {
    await queue({ rehearsal: true });
    const draft = await phone.claimStoryDraft(NOW);
    expect(draft?.rehearsal).toBe(true);
    expect(await phone.reportStoryDraft(draft!.id, { result: 'sharing' }, after(1))).toBe(false);
    expect(await phone.reportStoryDraft(draft!.id, { result: 'rehearsed' }, after(1))).toBe(true);
    await queue({ rehearsal: true });
    await settle(after(9 * 60));
    expect(publishPlain).not.toHaveBeenCalled();
  });

  it('drops a story whose event began, and keeps one that could not be sent', async () => {
    await queue({ title: 'Ya empezó', startsAt: after(60) });
    await queue({ title: 'Otra' });
    publishPlain.mockRejectedValueOnce(new Error('try later'));
    const first = await settle(after(8 * 60 + 5));
    expect(first.settled).toEqual(['"Ya empezó" was dropped: the event has begun']);
    expect(first.problems[0]).toContain('try later');

    expect((await settle(after(9 * 60))).settled[0]).toContain('"Otra" was posted without');
    expect(publishPlain).toHaveBeenCalledTimes(2);
  });

  it('leaves a shared story alone when the account cannot be read', async () => {
    await queue();
    const draft = await phone.claimStoryDraft(NOW);
    await phone.reportStoryDraft(draft!.id, { result: 'sharing' }, after(1));
    recentStories.mockRejectedValue(new Error('HTTP 500'));
    expect((await settle(after(60))).problems[0]).toContain('HTTP 500');
    expect(publishPlain).not.toHaveBeenCalled();
    expect((await only()).status).toBe('shared');
  });
});
