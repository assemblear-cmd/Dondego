import { InstagramApiError, createInstagramApi, readInstagramConfig } from '@/lib/instagram/graph';
import { hostImages, readHostingConfig } from '@/lib/instagram/hosting';

const TOKEN = 'TOKEN_EXAMPLE';
const config = { username: 'dondego_santiago', accessToken: TOKEN };
const post = { imageUrl: 'https://example.test/feed.jpg', caption: 'Hola', altText: 'Afiche' };

type Call = { method: string; url: string; params: URLSearchParams; headers: Headers };

/** Answers requests in order and remembers them. */
function network(...answers: ([number, unknown] | Error)[]) {
  const calls: Call[] = [];
  const fake = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({
      method: init.method ?? 'GET',
      url,
      params: (init.body as URLSearchParams) ?? new URL(url).searchParams,
      headers: new Headers(init.headers),
    });
    const answer = answers.shift();
    if (!answer) throw new Error(`unexpected request to ${url}`);
    if (answer instanceof Error) throw answer;
    return { ok: answer[0] < 300, status: answer[0], json: async () => answer[1] };
  }) as unknown as typeof fetch;
  return { calls, fetch: fake, wait: async () => {} };
}

describe('readInstagramConfig', () => {
  it('names the missing setting', () => {
    expect(() => readInstagramConfig({ INSTAGRAM_ACCESS_TOKEN: TOKEN })).toThrow('INSTAGRAM_USERNAME');
    expect(() => readInstagramConfig({ INSTAGRAM_USERNAME: 'a' })).toThrow('INSTAGRAM_ACCESS_TOKEN');
  });

  it('takes the handle with or without the @', () => {
    const env = { INSTAGRAM_USERNAME: ' @dondego_santiago ', INSTAGRAM_ACCESS_TOKEN: ` ${TOKEN}\n` };
    expect(readInstagramConfig(env)).toEqual(config);
  });
});

describe('createInstagramApi', () => {
  it('sends the token in the header and never in the address', async () => {
    const net = network([200, { user_id: '17', username: 'dondego_santiago' }]);
    expect(await createInstagramApi(config, net).accountId()).toBe('17');
    expect(net.calls[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(net.calls[0].url).not.toContain(TOKEN);
  });

  it('refuses a token that belongs to another account', async () => {
    const net = network([200, { user_id: '18', username: 'otra_cuenta' }]);
    await expect(createInstagramApi(config, net).accountId()).rejects.toThrow('@otra_cuenta');
  });

  it('reads the newest posts with the hour each went up', async () => {
    const net = network([
      200,
      { data: [{ caption: 'Hola', timestamp: '2026-12-29T14:52:00+0000' }, { timestamp: '2026-12-28T10:00:00+0000' }] },
    ]);
    expect(await createInstagramApi(config, net).recentPosts('17')).toEqual([
      { caption: 'Hola', postedAt: new Date('2026-12-29T14:52:00Z') },
      { caption: '', postedAt: new Date('2026-12-28T10:00:00Z') },
    ]);
    expect(net.calls[0].params.get('fields')).toBe('caption,timestamp');
  });

  it('reads when each story on the account went up', async () => {
    const net = network([200, { data: [{ id: '1', timestamp: '2026-12-31T23:15:45+0000' }] }]);
    expect(await createInstagramApi(config, net).recentStories('17')).toEqual([
      new Date('2026-12-31T23:15:45Z'),
    ]);
    expect(net.calls[0].url).toContain('/17/stories');
  });

  it('says what to do about an expired token', async () => {
    const net = network([400, { error: { code: 190, message: 'Error validating access token' } }]);
    await expect(createInstagramApi(config, net).accountId()).rejects.toThrow(
      /expired or was revoked.*INSTAGRAM_ACCESS_TOKEN/
    );
  });

  it('prepares a feed post with its caption and waits for the picture', async () => {
    const net = network(
      [200, { id: 'c1' }],
      [200, { status_code: 'IN_PROGRESS' }],
      [200, { status_code: 'FINISHED' }]
    );
    expect(await createInstagramApi(config, net).prepare('17', 'feed', post)).toBe('c1');
    expect(Object.fromEntries(net.calls[0].params)).toEqual({
      image_url: post.imageUrl,
      caption: 'Hola',
      alt_text: 'Afiche',
    });
    // Nothing here may make the post public.
    expect(net.calls.some((call) => call.url.includes('media_publish'))).toBe(false);
  });

  it('prepares a story without the fields a story cannot have', async () => {
    const net = network([200, { id: 'c2' }], [200, { status_code: 'FINISHED' }]);
    await createInstagramApi(config, net).prepare('17', 'story', post);
    expect(Object.fromEntries(net.calls[0].params)).toEqual({
      image_url: post.imageUrl,
      media_type: 'STORIES',
    });
  });

  it('passes on why a picture was refused', async () => {
    const net = network([200, { id: 'c1' }], [200, { status_code: 'ERROR', status: 'Error: ratio' }]);
    await expect(createInstagramApi(config, net).prepare('17', 'feed', post)).rejects.toThrow('ratio');
  });

  it('gives up on a picture that never finishes', async () => {
    const pending = Array.from({ length: 20 }, () => [200, { status_code: 'IN_PROGRESS' }] as [number, unknown]);
    const net = network([200, { id: 'c1' }], ...pending);
    await expect(createInstagramApi(config, net).prepare('17', 'feed', post)).rejects.toThrow('in time');
  });

  it('counts a post that went out even though the answer was lost', async () => {
    const net = network(new Error('timeout'), [200, { status_code: 'PUBLISHED' }]);
    await expect(createInstagramApi(config, net).publish('17', 'c1')).resolves.toBeUndefined();
  });

  it('reports a post that did not go out', async () => {
    const net = network(
      [500, { error: { code: 2, message: 'try later' } }],
      [200, { status_code: 'FINISHED' }]
    );
    await expect(createInstagramApi(config, net).publish('17', 'c1')).rejects.toBeInstanceOf(
      InstagramApiError
    );
  });
});

describe('hostImages', () => {
  const hosting = { repository: 'owner/repo', token: 'GH_EXAMPLE' };
  const files = [{ name: 'feed.jpg', bytes: Buffer.from('a') }];
  const objects: [number, unknown][] = [
    [201, { sha: 'blob' }],
    [201, { sha: 'tree' }],
    [201, { sha: 'commit' }],
  ];

  it('replaces the branch and addresses the pictures by commit', async () => {
    const net = network(...objects, [200, {}], [404, {}], [200, {}]);
    expect(await hostImages(files, hosting, net)).toEqual([
      'https://raw.githubusercontent.com/owner/repo/commit/feed.jpg',
    ]);
    const moved = net.calls[3];
    expect(moved.method).toBe('PATCH');
    expect(moved.url).toMatch(/refs\/heads\/instagram-media$/);
    // The public address is read as Meta will read it: signed in as nobody.
    expect(net.calls[5].headers.get('authorization')).toBeNull();
  });

  it('creates the branch on the first run', async () => {
    const net = network(...objects, [422, {}], [201, {}], [200, {}]);
    await hostImages(files, hosting, net);
    expect(net.calls[4].method).toBe('POST');
    expect(net.calls[4].url).toMatch(/git\/refs$/);
  });

  it('stops when GitHub refuses', async () => {
    await expect(hostImages(files, hosting, network([403, {}]))).rejects.toThrow('HTTP 403');
    expect(() => readHostingConfig({})).toThrow('GITHUB_TOKEN');
  });
});
