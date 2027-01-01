// The official Instagram API (Instagram API with Instagram Login).
//
// Publishing is two calls: a container, which makes Meta fetch the picture from
// a public URL, and `media_publish`, which puts it on the account. Nothing is
// visible to anyone until the second one.
//
// The access token is the account. It travels in the Authorization header and
// never in a URL, so it cannot end up in a log line or an error message.

import type { AccountPost } from '@/lib/instagram/mirror';

const API = 'https://graph.instagram.com/v27.0';
const TIMEOUT_MS = 60_000;

/** How often and how long to ask whether Meta has finished with a container. */
const POLL_MS = 3_000;
const POLL_ATTEMPTS = 20;

/** Meta's code for a token that expired, was revoked or was never valid. */
const INVALID_TOKEN = 190;

export class InstagramApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InstagramApiError';
  }
}

export type InstagramConfig = { username: string; accessToken: string };

export function readInstagramConfig(
  env: Record<string, string | undefined> = process.env
): InstagramConfig {
  const username = env.INSTAGRAM_USERNAME?.trim().replace(/^@/, '');
  const accessToken = env.INSTAGRAM_ACCESS_TOKEN?.trim();
  if (!username) throw new InstagramApiError('INSTAGRAM_USERNAME is not set.');
  if (!accessToken) {
    throw new InstagramApiError(
      'INSTAGRAM_ACCESS_TOKEN is not set. See docs/instagram-poster.md for where to get one.'
    );
  }
  return { username, accessToken };
}

export type InstagramSurface = 'feed' | 'story';

export type InstagramApi = {
  /** The account id, once the token is known to belong to `username`. */
  accountId(): Promise<string>;
  /** The newest posts, to see what the account already carries. */
  recentPosts(accountId: string): Promise<AccountPost[]>;
  /** When each story still on the account went up, whoever put it there. */
  recentStories(accountId: string): Promise<Date[]>;
  /** Hands Meta a picture and waits until it is ready to publish. */
  prepare(
    accountId: string,
    surface: InstagramSurface,
    post: { imageUrl: string; caption: string; altText: string }
  ): Promise<string>;
  /** Makes a prepared container public. */
  publish(accountId: string, containerId: string): Promise<void>;
};

export type InstagramApiOptions = {
  /** Tests replace the network and the clock. */
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
};

export function createInstagramApi(
  config: InstagramConfig,
  options: InstagramApiOptions = {}
): InstagramApi {
  const request = options.fetch ?? fetch;
  const wait = options.wait ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));

  async function call<T>(
    method: 'GET' | 'POST',
    path: string,
    params: Record<string, string>
  ): Promise<T> {
    const query = new URLSearchParams(params);
    const response = await request(method === 'GET' ? `${API}/${path}?${query}` : `${API}/${path}`, {
      method,
      headers: { authorization: `Bearer ${config.accessToken}` },
      body: method === 'POST' ? query : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null);
    if (response.ok && body) return body as T;

    const error = body?.error;
    if (error?.code === INVALID_TOKEN) {
      throw new InstagramApiError(
        'Instagram refused the access token: it has expired or was revoked. Generate a new one ' +
          'and update the INSTAGRAM_ACCESS_TOKEN secret — see docs/instagram-poster.md.'
      );
    }
    const detail = error?.error_user_msg ?? error?.message ?? 'no explanation given';
    throw new InstagramApiError(`Instagram answered HTTP ${response.status}: ${detail}`);
  }

  const containerStatus = (containerId: string) =>
    call<{ status_code?: string; status?: string }>('GET', containerId, {
      fields: 'status_code,status',
    });

  return {
    async accountId() {
      type Me = { user_id: string; username: string };
      const body = await call<Me & { data?: Me[] }>('GET', 'me', { fields: 'user_id,username' });
      const me = body.data?.[0] ?? body;
      if (me.username?.toLowerCase() !== config.username.toLowerCase()) {
        throw new InstagramApiError(
          `The access token belongs to @${me.username}, not @${config.username}. Nothing was posted.`
        );
      }
      return me.user_id;
    },

    async recentPosts(accountId) {
      type Media = { caption?: string; timestamp: string };
      const body = await call<{ data: Media[] }>('GET', `${accountId}/media`, {
        fields: 'caption,timestamp',
        limit: '25',
      });
      return body.data.map((post) => ({
        caption: post.caption ?? '',
        postedAt: new Date(post.timestamp),
      }));
    },

    async recentStories(accountId) {
      const body = await call<{ data: { timestamp: string }[] }>('GET', `${accountId}/stories`, {
        fields: 'timestamp',
      });
      return body.data.map((story) => new Date(story.timestamp));
    },

    async prepare(accountId, surface, { imageUrl, caption, altText }) {
      const { id } = await call<{ id: string }>(
        'POST',
        `${accountId}/media`,
        surface === 'feed'
          ? { image_url: imageUrl, caption, alt_text: altText }
          : // A story carries no caption, and the API offers no link sticker.
            { image_url: imageUrl, media_type: 'STORIES' }
      );
      for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
        const { status_code: code, status } = await containerStatus(id);
        if (code === 'FINISHED') return id;
        if (code !== 'IN_PROGRESS') {
          throw new InstagramApiError(`Instagram could not use the picture: ${status ?? code}`);
        }
        await wait(POLL_MS);
      }
      throw new InstagramApiError('Instagram did not finish processing the picture in time.');
    },

    async publish(accountId, containerId) {
      try {
        await call('POST', `${accountId}/media_publish`, { creation_id: containerId });
      } catch (error) {
        // A timeout or a 5xx says nothing about whether the post went out, and
        // recording it as failed would post it twice. The container knows.
        const after = await containerStatus(containerId).catch(() => null);
        if (after?.status_code !== 'PUBLISHED') throw error;
      }
    },
  };
}
