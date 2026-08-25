import {
  CAPTION_LIMIT,
  DEFAULT_HANDLE,
  accountHandle,
  buildInstagramCaption,
  buildStoryCard,
  displayUrl,
  instagramHashtags,
} from '@/lib/instagram/format';
import {
  aroundTypical,
  createRng,
  jitter,
  mousePath,
  readingDelay,
  typingPlan,
} from '@/lib/instagram/human';
import {
  MIRROR_WINDOW_HOURS,
  alreadyPostedToday,
  isThisWeekend,
  pickMirrorTarget,
} from '@/lib/instagram/mirror';
import { buildCardHtml, titleFontSize } from '@/lib/instagram/render';
import {
  InstagramConfigError,
  decodeSessionState,
  encodeSessionState,
  isSessionExpired,
  readInstagramSession,
  sessionExpiry,
  type StorageState,
} from '@/lib/instagram/session';
import type { PosterEvent } from '@/lib/poster/event';

// August 2026: the 21st is a Friday, so the 21st–23rd are that weekend.
const THURSDAY = new Date('2026-08-20T16:00:00Z'); // 12:00 in Santiago

const LONG_ENOUGH =
  'Una descripción suficientemente larga como para pasar el filtro mínimo del agente y llenar ' +
  'algo del espacio disponible en el pie de foto.';

function ev(overrides: Partial<PosterEvent> = {}): PosterEvent {
  return {
    source: 'show',
    id: 'show-1',
    title: 'Pronóstico de risas',
    venue: 'Teatro El Cachafaz',
    city: 'Santiago',
    startsAt: new Date('2026-08-22T01:15:00Z'), // Friday 21:15 in Santiago
    description: LONG_ENOUGH,
    imageUrl: 'https://example.test/poster.jpg',
    ticketUrl: 'https://ticketplus.cl/events/pronostico-de-risas-viernes-21-agosto',
    priceText: '8800 CLP',
    categories: ['comedia'],
    ...overrides,
  };
}

function row(overrides: Partial<Parameters<typeof pickMirrorTarget>[0][number]> = {}) {
  return {
    source: 'show',
    sourceId: 'a',
    title: 'A',
    startsAt: new Date('2026-08-22T01:15:00Z'),
    postedAt: new Date('2026-08-20T12:00:00Z'),
    ...overrides,
  };
}

describe('pickMirrorTarget', () => {
  it('takes the channel post the mirror has not carried over yet', () => {
    const older = row({ sourceId: 'a', postedAt: new Date('2026-08-20T06:00:00Z') });
    const newer = row({ sourceId: 'b', postedAt: new Date('2026-08-20T12:00:00Z') });

    expect(pickMirrorTarget([older, newer], new Set(), THURSDAY)?.sourceId).toBe('b');
    expect(pickMirrorTarget([older, newer], new Set(['show:b']), THURSDAY)?.sourceId).toBe('a');
    expect(pickMirrorTarget([older, newer], new Set(['show:a', 'show:b']), THURSDAY)).toBeNull();
  });

  it('never posts an event that has already started', () => {
    const started = row({ startsAt: new Date('2026-08-20T15:00:00Z') }); // an hour ago
    expect(pickMirrorTarget([started], new Set(), THURSDAY)).toBeNull();
  });

  it('still posts an event with no date at all', () => {
    expect(pickMirrorTarget([row({ startsAt: null })], new Set(), THURSDAY)?.sourceId).toBe('a');
  });

  it('lets a backlog go rather than catching up on it', () => {
    const stale = row({ postedAt: new Date(THURSDAY.getTime() - 40 * 3_600_000) });
    expect(MIRROR_WINDOW_HOURS).toBeLessThan(40);
    expect(pickMirrorTarget([stale], new Set(), THURSDAY)).toBeNull();
  });

  it('treats the same id in the two source tables as two different events', () => {
    const show = row({ source: 'show', sourceId: 'x' });
    expect(pickMirrorTarget([show], new Set(['event:x']), THURSDAY)?.source).toBe('show');
  });
});

describe('isThisWeekend', () => {
  it('banners the coming Friday–Sunday and nothing else', () => {
    expect(isThisWeekend(ev(), THURSDAY)).toBe(true);
    expect(isThisWeekend(ev({ startsAt: new Date('2026-08-25T23:00:00Z') }), THURSDAY)).toBe(false);
    expect(isThisWeekend(ev({ startsAt: null }), THURSDAY)).toBe(false);
  });
});

describe('displayUrl', () => {
  it('strips what a reader does not need', () => {
    expect(displayUrl('https://www.ticketplus.cl/events/abc')).toBe('ticketplus.cl/events/abc');
    expect(displayUrl('http://dondego.cl/')).toBe('dondego.cl');
  });

  it('keeps the host whole when it has to cut', () => {
    const cut = displayUrl('https://ticketplus.cl/events/una-ruta-muy-larga-que-no-cabe', 24);
    expect(cut.length).toBeLessThanOrEqual(24);
    expect(cut.startsWith('ticketplus.cl')).toBe(true);
    expect(cut.endsWith('…')).toBe(true);
  });
});

describe('instagramHashtags', () => {
  it('leads with the brand, then the event, then discovery', () => {
    const tags = instagramHashtags(ev(), { isThisWeekend: true });
    expect(tags.slice(0, 3)).toEqual(['#DondeGO', '#Santiago', '#Comedia']);
    expect(tags).toContain('#FinDeSemana');
  });

  it('never repeats a tag and never runs long', () => {
    const tags = instagramHashtags(ev({ categories: ['otros'] }), { isThisWeekend: true });
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags.length).toBeLessThanOrEqual(10);
  });
});

describe('buildInstagramCaption', () => {
  it('carries every required fact', () => {
    const caption = buildInstagramCaption(ev(), { isThisWeekend: true });
    expect(caption).toContain('ESTE FIN DE SEMANA');
    expect(caption).toContain('Pronóstico de risas');
    expect(caption).toContain('Teatro El Cachafaz');
    expect(caption).toContain('viernes, 21 de agosto · 21:15');
    expect(caption).toContain('8800 CLP');
    expect(caption).toContain('link en la bio');
    expect(caption).toContain('ticketplus.cl/events/pronostico-de-risas');
    expect(caption).toContain('#DondeGO');
  });

  it('flattens markup instead of escaping it, since a caption has none', () => {
    const caption = buildInstagramCaption(
      ev({ title: 'Rock & <b>Roll</b>', description: `<p>${LONG_ENOUGH}</p>` }),
      {}
    );
    expect(caption).not.toMatch(/<[a-z/]/i);
    expect(caption).not.toContain('&amp;');
    expect(caption).toContain('Rock & Roll');
  });

  it('drops the banner when the event is not this weekend', () => {
    expect(buildInstagramCaption(ev(), {})).not.toContain('ESTE FIN DE SEMANA');
  });

  it('stays inside the limit by shrinking the description, never the facts', () => {
    const caption = buildInstagramCaption(ev({ description: 'x '.repeat(4000) }), { limit: 420 });
    expect(caption.length).toBeLessThanOrEqual(420);
    expect(caption).toContain('Teatro El Cachafaz');
    expect(caption).toContain('#DondeGO');
  });

  it('drops the description entirely when there is no room worth using', () => {
    const caption = buildInstagramCaption(ev({ description: LONG_ENOUGH }), { limit: 260 });
    expect(caption).not.toContain('descripción');
    expect(caption).toContain('link en la bio');
  });

  it('defaults to Instagram’s own limit', () => {
    expect(CAPTION_LIMIT).toBe(2200);
    expect(buildInstagramCaption(ev({ description: 'y '.repeat(5000) })).length).toBeLessThanOrEqual(
      CAPTION_LIMIT
    );
  });
});

describe('buildStoryCard', () => {
  it('keeps a viewer to the one thing they can act on', () => {
    const card = buildStoryCard(ev(), { isThisWeekend: true });
    expect(card.banner).toBe('ESTE FIN DE SEMANA');
    expect(card.callToAction).toContain('link en la bio');
    // A URL on a story is unclickable and unreadable in five seconds.
    expect(card.callToAction).not.toContain('ticketplus.cl');
  });

  it('cuts a title that would overrun its box', () => {
    const card = buildStoryCard(ev({ title: 'Muy '.repeat(60) }));
    expect(card.title.length).toBeLessThanOrEqual(85);
    expect(card.title.endsWith('…')).toBe(true);
  });

  it('has no banner outside the weekend', () => {
    expect(buildStoryCard(ev()).banner).toBeNull();
  });
});

describe('buildCardHtml', () => {
  const card = buildStoryCard(ev({ title: 'Rock & "Roll" <script>' }), { isThisWeekend: true });

  it('renders at the size Instagram wants', () => {
    expect(buildCardHtml(card, { kind: 'story' })).toContain('height: 1920px');
    // Square, so Instagram's cropper opens on an exact fit and needs no driving.
    expect(buildCardHtml(card, { kind: 'feed' })).toContain('height: 1080px');
  });

  it('escapes the event text instead of letting it become markup', () => {
    const html = buildCardHtml(card, { kind: 'feed' });
    // The tag is dropped when the title is flattened; what survives is still
    // escaped, so no event title can ever become part of the document.
    expect(html).toContain('Rock &amp; &quot;Roll&quot;');
    expect(html).not.toContain('<script>');
  });

  it('embeds the poster rather than fetching it', () => {
    const html = buildCardHtml(card, { kind: 'story', posterDataUri: 'data:image/png;base64,AAA' });
    expect(html).toContain('data:image/png;base64,AAA');
    expect(html).not.toMatch(/src="http/);
  });

  it('still renders when the poster could not be downloaded', () => {
    const plain = buildStoryCard(ev());
    const html = buildCardHtml(plain, { kind: 'story', posterDataUri: null });
    expect(html).toContain(plain.title);
    expect(html).toContain('backdrop--empty');
  });

  it('shrinks the headline as the title grows', () => {
    expect(titleFontSize('Corto', 'story')).toBeGreaterThan(titleFontSize('x'.repeat(70), 'story'));
    expect(titleFontSize('Corto', 'story')).toBeGreaterThan(titleFontSize('Corto', 'feed'));
  });
});

describe('human timing', () => {
  it('replays identically from the same seed', () => {
    const a = typingPlan('hola mundo', createRng(7));
    const b = typingPlan('hola mundo', createRng(7));
    expect(a).toEqual(b);
    expect(typingPlan('hola mundo', createRng(8))).not.toEqual(a);
  });

  it('types one keystroke per character, emoji included', () => {
    // Naive split('') would cut this emoji in half and type two of nothing.
    const plan = typingPlan('a🎭b', createRng(1));
    expect(plan.map((stroke) => stroke.char)).toEqual(['a', '🎭', 'b']);
  });

  it('never types at a constant rate', () => {
    const delays = typingPlan('a'.repeat(200), createRng(3)).map((stroke) => stroke.delay);
    expect(new Set(delays).size).toBeGreaterThan(20);
    expect(Math.min(...delays)).toBeGreaterThanOrEqual(0);
  });

  it('pauses longer at punctuation than mid-word', () => {
    const rng = createRng(11);
    const average = (chars: string) => {
      const plan = typingPlan(chars.repeat(200), rng);
      return plan.reduce((sum, stroke) => sum + stroke.delay, 0) / plan.length;
    };
    expect(average('.')).toBeGreaterThan(average('a'));
  });

  it('keeps jitter inside its bounds', () => {
    const rng = createRng(5);
    for (let i = 0; i < 200; i += 1) {
      const value = jitter(rng, 10, 20);
      expect(value).toBeGreaterThanOrEqual(10);
      expect(value).toBeLessThanOrEqual(20);
    }
  });

  it('clusters around the typical value instead of spreading flat', () => {
    const rng = createRng(9);
    const samples = Array.from({ length: 500 }, () => aroundTypical(rng, 100, 50));
    const near = samples.filter((value) => Math.abs(value - 100) <= 25).length;
    expect(near / samples.length).toBeGreaterThan(0.5);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(0);
  });

  it('spends longer looking at a long caption than a short one', () => {
    const rng = createRng(2);
    expect(readingDelay('x'.repeat(600), rng)).toBeGreaterThan(readingDelay('ok', rng));
  });
});

describe('mousePath', () => {
  const from = { x: 10, y: 10 };
  const to = { x: 500, y: 400 };

  it('starts and ends exactly on the two points', () => {
    const path = mousePath(from, to, 20, createRng(4));
    expect(path).toHaveLength(20);
    expect(path[0]).toEqual(from);
    // Landing off-target by even a pixel is how a click misses its button.
    expect(path[path.length - 1]).toEqual(to);
  });

  it('arcs rather than interpolating in a straight line', () => {
    const path = mousePath(from, to, 24, createRng(6));
    const straight = path.map((_, index) => ({
      x: from.x + ((to.x - from.x) * index) / (path.length - 1),
      y: from.y + ((to.y - from.y) * index) / (path.length - 1),
    }));
    const drift = path.reduce(
      (max, point, index) =>
        Math.max(max, Math.hypot(point.x - straight[index].x, point.y - straight[index].y)),
      0
    );
    expect(drift).toBeGreaterThan(2);
  });

  it('survives being asked for a degenerate path', () => {
    expect(mousePath(from, from, 1, createRng(1))).toHaveLength(2);
  });
});

describe('session state', () => {
  const state: StorageState = {
    cookies: [
      {
        name: 'sessionid',
        value: 'super-secret-value',
        domain: '.instagram.com',
        path: '/',
        expires: 1_800_000_000,
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      },
    ],
    origins: [],
  };

  it('round-trips through the base64 a CI secret can hold', () => {
    expect(decodeSessionState(encodeSessionState(state), 'test')).toEqual(state);
  });

  it('accepts raw JSON too, which is what the local file holds', () => {
    expect(decodeSessionState(JSON.stringify(state), 'test')).toEqual(state);
  });

  it('rejects anything that is not a session state', () => {
    expect(() => decodeSessionState('not json at all', 'TEST_VAR')).toThrow(InstagramConfigError);
    expect(() => decodeSessionState('{"nope":1}', 'TEST_VAR')).toThrow(/no "cookies" array/);
  });

  it('reads the login cookie’s expiry', () => {
    expect(sessionExpiry(state)?.toISOString()).toBe(new Date(1_800_000_000_000).toISOString());
    expect(sessionExpiry({ cookies: [], origins: [] })).toBeNull();
  });

  it('knows when the login has run out', () => {
    const session = { storageState: state, username: 'dondego', expiresAt: new Date(1_000) };
    expect(isSessionExpired(session, new Date(2_000))).toBe(true);
    expect(isSessionExpired(session, new Date(500))).toBe(false);
    expect(
      isSessionExpired({ storageState: state, username: 'dondego', expiresAt: null })
    ).toBe(false);
  });

  it('reads a configured session out of the environment', () => {
    const session = readInstagramSession({
      INSTAGRAM_USERNAME: '@dondego',
      INSTAGRAM_SESSION_STATE: encodeSessionState(state),
    });
    expect(session.username).toBe('dondego');
    expect(session.storageState.cookies).toHaveLength(1);
  });

  it('says what is missing rather than failing inside a browser', () => {
    expect(() => readInstagramSession({})).toThrow(/INSTAGRAM_USERNAME/);
    expect(() =>
      readInstagramSession({ INSTAGRAM_USERNAME: 'dondego' })
    ).toThrow(/instagram:login/);
  });

  it('refuses a state captured before the login finished', () => {
    const halfway = { cookies: [{ ...state.cookies[0], name: 'csrftoken' }], origins: [] };
    expect(() =>
      readInstagramSession({
        INSTAGRAM_USERNAME: 'dondego',
        INSTAGRAM_SESSION_STATE: encodeSessionState(halfway),
      })
    ).toThrow(/sessionid/);
  });

  it('never puts the cookie value into an error message', () => {
    // The state is the account; an error that quotes it leaks it into CI logs.
    let message = '';
    try {
      decodeSessionState(`{"cookies": [{"value": "super-secret-value"} `, 'TEST_VAR');
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).not.toContain('super-secret-value');
    expect(message).toContain('TEST_VAR');
  });
});

describe('the handle the artwork signs itself with', () => {
  // The session check refuses to post when the saved cookies belong to someone
  // other than INSTAGRAM_USERNAME. The cards have to be held to the same name,
  // or a correct run still publishes a card pointing at the wrong account.
  it('is the account named in the environment', () => {
    expect(accountHandle({ INSTAGRAM_USERNAME: 'dondego_santiago' })).toBe('@dondego_santiago');
  });

  it('accepts the handle written with its @, as a person would paste it', () => {
    expect(accountHandle({ INSTAGRAM_USERNAME: ' @dondego_santiago ' })).toBe('@dondego_santiago');
  });

  it('falls back rather than throwing, because --render-only has no session', () => {
    expect(accountHandle({})).toBe(DEFAULT_HANDLE);
    expect(accountHandle({ INSTAGRAM_USERNAME: '   ' })).toBe(DEFAULT_HANDLE);
  });
});

describe('the one-a-day ceiling', () => {
  // The channel posts every six hours and this mirror runs off the back of it,
  // so without a ceiling one day on the channel is four posts on Instagram.
  it('lets the first run of the day through', () => {
    expect(alreadyPostedToday(null, new Date('2026-08-25T12:00:00Z'))).toBe(false);
  });

  it('stops the three runs that follow it', () => {
    const morning = new Date('2026-08-25T12:00:00Z'); // 08:00 in Santiago
    const evening = new Date('2026-08-25T22:00:00Z'); // 18:00, same day there
    expect(alreadyPostedToday(morning, evening)).toBe(true);
  });

  it('opens again the next day', () => {
    const yesterday = new Date('2026-08-24T12:00:00Z');
    expect(alreadyPostedToday(yesterday, new Date('2026-08-25T12:00:00Z'))).toBe(false);
  });

  it('counts Santiago days, not UTC ones', () => {
    // Both are 25 August in UTC, but 02:00Z is still the 24th in Santiago —
    // counting UTC days here would swallow a day's post every evening.
    const lateOnTheTwentyFourth = new Date('2026-08-25T02:00:00Z');
    const morningOfTheTwentyFifth = new Date('2026-08-25T13:00:00Z');
    expect(alreadyPostedToday(lateOnTheTwentyFourth, morningOfTheTwentyFifth)).toBe(false);
  });
});
