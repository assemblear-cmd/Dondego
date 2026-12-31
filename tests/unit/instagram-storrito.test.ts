// @vitest-environment node
import {
  createStorrito,
  readStorritoConfig,
  storyHtml,
  type LinkedStory,
} from '@/lib/instagram/storrito';

const STORY: LinkedStory = {
  imageUrl: 'https://host.test/story-link.jpg',
  link: { url: 'https://tickets.test/e?a=1&b=2', text: 'Comprar entradas' },
  linkTop: 1400,
};

type Reply = { status?: number; body?: unknown } | Error;

/** Answers each procedure from its own list, repeating the last answer. */
function serverWith(replies: Record<string, Reply[]>) {
  const calls: { procedure: string; body: Record<string, string>; authorization: string }[] = [];
  const request = vi.fn(async (url: string, init: RequestInit) => {
    const procedure = url.replace('https://org.storrito.com/api/v1/', '');
    calls.push({
      procedure,
      body: JSON.parse(init.body as string),
      authorization: (init.headers as Record<string, string>).authorization,
    });
    const list = replies[procedure];
    const reply = list.length > 1 ? (list.shift() as Reply) : list[0];
    if (reply instanceof Error) throw reply;
    return Response.json(reply.body ?? {}, { status: reply.status ?? 200 });
  });
  const storrito = createStorrito(
    { apiUrl: 'https://org.storrito.com/api/v1', token: 'TOKEN_EXAMPLE' },
    { fetch: request as unknown as typeof fetch, wait: async () => undefined }
  );
  const count = (procedure: string) => calls.filter((call) => call.procedure === procedure).length;
  return { storrito, calls, count };
}

const SCHEDULE = 'schedule-instagram-story';
const STATUS = 'status-instagram-story';
const CANCEL = 'cancel-instagram-story';
const status = (value: string, errorMessage?: string) => ({ body: { status: value, errorMessage } });

describe('readStorritoConfig', () => {
  const token = 'TOKEN_EXAMPLE';

  it('is off when nothing is set, as an unset secret reads', () => {
    expect(readStorritoConfig({})).toBeNull();
    expect(readStorritoConfig({ STORRITO_API_URL: '', STORRITO_API_TOKEN: '' })).toBeNull();
  });

  it('takes the address however it was copied', () => {
    for (const address of ['https://org.storrito.com', 'https://org.storrito.com/api/v1/']) {
      expect(readStorritoConfig({ STORRITO_API_URL: address, STORRITO_API_TOKEN: token })).toEqual({
        apiUrl: 'https://org.storrito.com/api/v1',
        token,
      });
    }
  });

  it.each([
    ['', token],
    ['https://org.storrito.com', ''],
    ['http://org.storrito.com', token],
    ['https://storrito.com.example.test', token],
    ['org', token],
  ])('refuses to send the token to %j', (STORRITO_API_URL, STORRITO_API_TOKEN) => {
    expect(() => readStorritoConfig({ STORRITO_API_URL, STORRITO_API_TOKEN })).toThrow(/STORRITO/);
  });
});

describe('storyHtml', () => {
  it('escapes what comes from somebody else', () => {
    const html = storyHtml({
      ...STORY,
      link: { url: 'https://t.test/?q="><script>&b', text: 'a "b" <c>' },
    });
    expect(html).toContain('url="https://t.test/?q=&quot;&gt;&lt;script&gt;&amp;b"');
    expect(html).toContain('text="a &quot;b&quot; &lt;c&gt;"');
    expect(html).toContain('top:1400px');
  });
});

describe('publish', () => {
  it('returns once the story is up', async () => {
    const { storrito, calls } = serverWith({
      [SCHEDULE]: [{ body: { warnings: ['resized'] } }],
      [STATUS]: [status('scheduled'), new Error('blip'), status('executed')],
    });
    expect(await storrito.publish('dondego_santiago', STORY)).toEqual(['resized']);
    expect(calls[0]).toMatchObject({
      procedure: SCHEDULE,
      authorization: 'Bearer TOKEN_EXAMPLE',
      body: { instagramUsername: 'dondego_santiago', html: storyHtml(STORY) },
    });
    expect(new Set(calls.map(({ body }) => body.storyPostUuid)).size).toBe(1);
  });

  it('asks again under the same id when the server is busy', async () => {
    const { storrito, calls, count } = serverWith({
      [SCHEDULE]: [{ status: 429 }, new Error('timeout'), {}],
      [STATUS]: [status('executed')],
    });
    await storrito.publish('dondego_santiago', STORY);
    expect(count(SCHEDULE)).toBe(3);
    expect(new Set(calls.map(({ body }) => body.storyPostUuid)).size).toBe(1);
  });

  it.each([
    ['a refusal', [{ status: 400, body: { errorMessage: 'not connected' } }], false],
    ['no answer', [new Error('timeout')], true],
    ['a refusal after no answer', [new Error('timeout'), { status: 400 }], true],
    ['a crash', [{ status: 500 }], true],
  ])('knows whether the story may be up after %s', async (_name, replies, mayHavePosted) => {
    const { storrito } = serverWith({ [SCHEDULE]: replies });
    await expect(storrito.publish('dondego_santiago', STORY)).rejects.toMatchObject({
      name: 'StorritoError',
      mayHavePosted,
    });
  });

  it('passes on why Instagram refused it', async () => {
    const { storrito } = serverWith({
      [SCHEDULE]: [{}],
      [STATUS]: [status('failed', 'login required')],
    });
    await expect(storrito.publish('dondego_santiago', STORY)).rejects.toMatchObject({
      message: expect.stringContaining('login required'),
      mayHavePosted: false,
    });
  });

  it('takes back a story that is not up in time', async () => {
    const late = serverWith({ [SCHEDULE]: [{}], [STATUS]: [status('scheduled')], [CANCEL]: [{}] });
    await expect(late.storrito.publish('dondego_santiago', STORY)).rejects.toMatchObject({
      mayHavePosted: false,
    });
    expect(late.count(CANCEL)).toBe(1);

    const stuck = serverWith({
      [SCHEDULE]: [{}],
      [STATUS]: [status('scheduled')],
      [CANCEL]: [{ status: 400 }],
    });
    await expect(stuck.storrito.publish('dondego_santiago', STORY)).rejects.toMatchObject({
      mayHavePosted: true,
    });
  });
});

describe('draft', () => {
  it('posts nothing', async () => {
    const { storrito, calls } = serverWith({ 'create-draft': [{}] });
    expect(await storrito.draft('Fiesta', STORY)).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ name: 'Fiesta', html: storyHtml(STORY) });
  });
});
