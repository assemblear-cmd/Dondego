import { randomUUID } from 'node:crypto';

// Publishing a story whose link can be tapped.
//
// The only such link is Instagram's link sticker, and Instagram's API publishes
// no stickers. Storrito does: it runs the Instagram app itself, signed in to the
// account, and is told what to post over HTTP. It is a paid service that holds
// the account's password, so it is used only when its two secrets are set; see
// docs/instagram-poster.md.
//
// API reference: https://storrito.com/documentation/api/v1/

/** Storing a story renders it in a browser over there, and can take minutes. */
const SCHEDULE_TIMEOUT_MS = 150_000;
const TIMEOUT_MS = 30_000;
const ATTEMPTS = 3;
const RETRY_MS = 3_000;

/** How often and how long to ask whether the story is up. */
const POLL_MS = 5_000;
const POLL_ATTEMPTS = 72;

/** As tall as Instagram lets a link sticker be, and a little room. */
export const STICKER_HEIGHT = 150;

export class StorritoError extends Error {
  /**
   * `mayHavePosted` is set when nobody knows whether the story went up, and
   * sending it another way could put it on the account twice.
   */
  constructor(
    message: string,
    readonly mayHavePosted = false
  ) {
    super(message);
    this.name = 'StorritoError';
  }
}

export type StorritoConfig = { apiUrl: string; token: string };

/** Null when Storrito is not set up, which is fine: the story goes without a sticker. */
export function readStorritoConfig(
  env: Record<string, string | undefined> = process.env
): StorritoConfig | null {
  const address = env.STORRITO_API_URL?.trim();
  const token = env.STORRITO_API_TOKEN?.trim();
  if (!address && !token) return null;
  if (!address || !token) {
    throw new StorritoError('STORRITO_API_URL and STORRITO_API_TOKEN only work together.');
  }
  const url = URL.canParse(address) ? new URL(address) : null;
  // The token goes wherever this points.
  if (url?.protocol !== 'https:' || !url.hostname.endsWith('.storrito.com')) {
    throw new StorritoError('STORRITO_API_URL is not an https address at storrito.com.');
  }
  return { apiUrl: `${url.origin}/api/v1`, token };
}

export type LinkedStory = {
  /** A public address of the 1080x1920 picture. */
  imageUrl: string;
  link: { url: string; text: string };
  /** Where the picture leaves room for the sticker, in pixels from its top. */
  linkTop: number;
};

const attribute = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

/** The story as Storrito wants it: a page with the picture and the sticker on it. */
export function storyHtml({ imageUrl, link, linkTop }: LinkedStory): string {
  return (
    '<insta-story>' +
    `<img src="${attribute(imageUrl)}" style="position:absolute;top:0;left:0;width:100%;height:100%">` +
    `<div style="position:absolute;top:${linkTop}px;left:0;width:100%;height:${STICKER_HEIGHT}px;` +
    'display:flex;align-items:center;justify-content:center">' +
    `<insta-link url="${attribute(link.url)}" text="${attribute(link.text)}" size="instagram"></insta-link>` +
    '</div></insta-story>'
  );
}

/** Both resolve with whatever Storrito found odd about the story. */
export type Storrito = {
  /** Puts the story on the account, and returns once it is there. */
  publish(username: string, story: LinkedStory): Promise<string[]>;
  /** Leaves the story in Storrito's gallery to be looked at. Posts nothing. */
  draft(name: string, story: LinkedStory): Promise<string[]>;
};

export type StorritoOptions = {
  /** Tests replace the network and the clock. */
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
};

export function createStorrito(config: StorritoConfig, options: StorritoOptions = {}): Storrito {
  const request = options.fetch ?? fetch;
  const wait = options.wait ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));

  /** Safe to repeat: every story carries an id, and Storrito takes an id once. */
  async function call<T>(
    procedure: string,
    params: Record<string, string>,
    timeout = TIMEOUT_MS
  ): Promise<T> {
    // Set by any attempt that may have been carried out without saying so.
    let mayHavePosted = false;
    for (let attempt = 1; ; attempt += 1) {
      const last = attempt === ATTEMPTS;
      let response: Response;
      try {
        response = await request(`${config.apiUrl}/${procedure}`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${config.token}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(params),
          signal: AbortSignal.timeout(timeout),
        });
      } catch {
        mayHavePosted = true;
        if (last) throw new StorritoError(`Storrito did not answer ${procedure}.`, true);
        await wait(RETRY_MS);
        continue;
      }
      mayHavePosted ||= response.status >= 500;
      if (!last && (response.status === 429 || response.status >= 500)) {
        await wait(RETRY_MS);
        continue;
      }
      const body = await response.json().catch(() => null);
      if (response.ok && body) return body as T;
      throw new StorritoError(
        `Storrito answered ${procedure} with HTTP ${response.status}: ` +
          (body?.errorMessage ?? 'no explanation given'),
        mayHavePosted || response.ok
      );
    }
  }

  return {
    async publish(username, story) {
      const id = { storyPostUuid: randomUUID() };
      const { warnings } = await call<{ warnings?: string[] }>(
        'schedule-instagram-story',
        { ...id, instagramUsername: username, html: storyHtml(story) },
        SCHEDULE_TIMEOUT_MS
      );

      const isUp = async () => {
        type State = { status: string; errorMessage?: string };
        // A question that went unanswered is asked again on the next round.
        const state = await call<State>('status-instagram-story', id).catch(() => null);
        if (state?.status === 'failed' || state?.status === 'canceled') {
          throw new StorritoError(
            `Storrito could not post the story: ${state.errorMessage ?? state.status}`
          );
        }
        return state?.status === 'executed';
      };
      for (let attempt = 0; attempt < POLL_ATTEMPTS; attempt += 1) {
        if (await isUp()) return warnings ?? [];
        await wait(POLL_MS);
      }
      // Taken back, or it could still go up beside the one sent in its place.
      const cancelled = await call('cancel-instagram-story', id).then(
        () => true,
        () => false
      );
      if (!cancelled && (await isUp())) return warnings ?? [];
      throw new StorritoError('Storrito did not post the story in time.', !cancelled);
    },

    async draft(name, story) {
      const { warnings } = await call<{ warnings?: string[] }>(
        'create-draft',
        { draftUuid: randomUUID(), name, folderName: 'DondeGO', html: storyHtml(story) },
        SCHEDULE_TIMEOUT_MS
      );
      return warnings ?? [];
    },
  };
}
