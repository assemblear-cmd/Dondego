import type { BrowserContext } from '@playwright/test';

import type { StoryCard } from '@/lib/instagram/format';

// Turning a poster into the two pictures Instagram wants.
//
// A scraped poster is whatever shape the venue uploaded — portrait, square,
// 3:1 banner. Instagram's own cropper would either letterbox it or eat the
// title, and driving that cropper is the most fragile step in the whole flow.
// So the pictures are composed here instead, at exactly the sizes Instagram
// accepts, and the upload is a finished frame that needs no cropping at all.
//
// The renderer is the browser that is already open for the posting run, so
// this costs no dependency: an HTML page screenshotted at a fixed viewport.

/**
 * Square, deliberately. Instagram opens its cropper on 1:1, so a square upload
 * is the one shape that needs no cropping at all — and the cropper is the most
 * fragile control in the whole flow to have to drive.
 */
export const FEED_SIZE = { width: 1080, height: 1080 };
export const STORY_SIZE = { width: 1080, height: 1920 };

const CORAL = '#E21B2D';
const INK = '#12061F';

export type CardKind = 'feed' | 'story';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Long titles have to shrink, or they overrun the panel they sit in. */
export function titleFontSize(title: string, kind: CardKind): number {
  const base = kind === 'story' ? 82 : 68;
  if (title.length <= 28) return base;
  if (title.length <= 48) return Math.round(base * 0.82);
  if (title.length <= 68) return Math.round(base * 0.68);
  return Math.round(base * 0.58);
}

export type CardHtmlOptions = {
  kind: CardKind;
  /** The poster, already inlined. Absent when the download failed. */
  posterDataUri?: string | null;
};

/**
 * The card as one self-contained document: no network, no fonts to fetch, no
 * scripts. Pure so the layout can be asserted on without opening a browser.
 */
export function buildCardHtml(card: StoryCard, options: CardHtmlOptions): string {
  const { kind } = options;
  const size = kind === 'story' ? STORY_SIZE : FEED_SIZE;
  const poster = options.posterDataUri ?? null;

  // Instagram's own chrome covers roughly the top and bottom 250px of a story,
  // so a story keeps its content inside that, while a feed frame uses it all.
  const safeTop = kind === 'story' ? 230 : 64;
  const safeBottom = kind === 'story' ? 250 : 64;

  const facts = [
    card.place ? `<li><span class="i">📍</span>${escapeHtml(card.place)}</li>` : '',
    card.when ? `<li><span class="i">🗓</span>${escapeHtml(card.when)}</li>` : '',
    card.price ? `<li><span class="i">🎟</span>${escapeHtml(card.price)}</li>` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const backdrop = poster
    ? `<div class="backdrop" style="background-image:url('${poster}')"></div>`
    : '<div class="backdrop backdrop--empty"></div>';

  const art = poster
    ? `<div class="art"><img src="${poster}" alt=""></div>`
    : `<div class="art art--empty"><span>${escapeHtml(card.handle)}</span></div>`;

  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body {
    width: ${size.width}px;
    height: ${size.height}px;
    background: ${INK};
    color: #fff;
    font-family: Inter, 'Noto Sans', 'DejaVu Sans', 'Helvetica Neue', Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    overflow: hidden;
  }
  .frame { position: relative; width: 100%; height: 100%; overflow: hidden; }
  /* The poster, blown up and blurred, is the background: it fills any aspect
     ratio without bars and keeps the card in the event's own colours. */
  .backdrop {
    position: absolute; inset: -80px;
    background-size: cover; background-position: center;
    filter: blur(48px) saturate(1.35) brightness(0.62);
    transform: scale(1.12);
  }
  .backdrop--empty { background: radial-gradient(circle at 30% 20%, #3a1230, ${INK} 70%); }
  .scrim {
    position: absolute; inset: 0;
    background: linear-gradient(180deg, rgba(18,6,31,.35) 0%, rgba(18,6,31,.05) 32%, rgba(18,6,31,.82) 68%, rgba(18,6,31,.97) 100%);
  }
  .content {
    position: absolute; inset: 0;
    display: flex; flex-direction: column; align-items: center;
    padding: ${safeTop}px 72px ${safeBottom}px;
  }
  .banner {
    align-self: flex-start;
    background: ${CORAL}; color: #fff;
    font-size: 34px; font-weight: 800; letter-spacing: .16em;
    padding: 16px 28px; border-radius: 999px; margin-bottom: 28px;
    box-shadow: 0 12px 40px rgba(226,27,45,.45);
  }
  .art {
    width: 100%; flex: 1 1 auto; min-height: 0;
    border-radius: 36px; overflow: hidden;
    background: rgba(255,255,255,.06);
    box-shadow: 0 32px 80px rgba(0,0,0,.55);
    display: flex; align-items: center; justify-content: center;
  }
  /* contain, not cover: a poster is mostly type, and cropping it cuts the
     name off the event. The blurred backdrop fills whatever is left. */
  .art img { width: 100%; height: 100%; object-fit: contain; display: block; }
  .art--empty span { font-size: 64px; font-weight: 800; opacity: .35; }
  .panel { width: 100%; flex: 0 0 auto; padding-top: 40px; }
  h1 {
    font-size: ${titleFontSize(card.title, kind)}px;
    line-height: 1.08; font-weight: 800; letter-spacing: -.02em;
    text-shadow: 0 4px 24px rgba(0,0,0,.55);
  }
  ul { list-style: none; margin-top: 26px; display: grid; gap: 14px; }
  li { display: flex; gap: 16px; align-items: baseline; font-size: 38px; font-weight: 500; opacity: .95; }
  .i { width: 46px; flex: 0 0 46px; font-size: 34px; }
  .cta {
    margin-top: 34px; display: flex; align-items: center; justify-content: space-between;
    gap: 24px; border-top: 2px solid rgba(255,255,255,.22); padding-top: 26px;
  }
  .cta b { font-size: 32px; font-weight: 700; color: #fff; }
  .cta span { font-size: 32px; font-weight: 800; color: ${CORAL}; background: #fff;
    padding: 12px 24px; border-radius: 999px; }
</style>
</head>
<body>
  <div class="frame">
    ${backdrop}
    <div class="scrim"></div>
    <div class="content">
      ${card.banner ? `<div class="banner">${escapeHtml(card.banner)}</div>` : ''}
      ${art}
      <div class="panel">
        <h1>${escapeHtml(card.title)}</h1>
        <ul>
${facts}
        </ul>
        <div class="cta">
          <b>${escapeHtml(card.callToAction)}</b>
          <span>${escapeHtml(card.handle)}</span>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

/**
 * Screenshots one card to `outPath`. Uses a throwaway page in the run's own
 * context, so nothing about the logged-in session is disturbed.
 */
export async function renderCard(
  context: BrowserContext,
  card: StoryCard,
  options: CardHtmlOptions & { outPath: string }
): Promise<string> {
  const size = options.kind === 'story' ? STORY_SIZE : FEED_SIZE;
  const page = await context.newPage();
  try {
    // deviceScaleFactor is 2 on the posting context; the card is already at
    // full pixel size, so the screenshot is taken at 1:1 from its own viewport.
    await page.setViewportSize(size);
    await page.setContent(buildCardHtml(card, options), { waitUntil: 'load' });
    // Give the decoder a beat: a screenshot taken before the data URI paints
    // ships a blank frame.
    await page.waitForTimeout(400);
    await page.screenshot({ path: options.outPath, type: 'jpeg', quality: 92, scale: 'css' });
    return options.outPath;
  } finally {
    await page.close().catch(() => undefined);
  }
}
