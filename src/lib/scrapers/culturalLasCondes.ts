// ---- Corporación Cultural de Las Condes (culturallascondes.cl) --------------
//
// Not to be confused with the `lascondes` adapter, which reads tmlascondes.cl —
// the municipal *theatre*. This is the borough's cultural corporation: a
// separate programme across Centro Cultural Las Condes, Centro Artesanal Los
// Dominicos, Casa-Museo Santa Rosa de Apoquindo and the MUI, none of which
// reached the catalogue because the site publishes no JSON-LD.
//
// It is WordPress with no event post type — each event is an ordinary post — so
// the REST index enumerates and each post page states the run in three
// icon-tagged boxes:
//
//   <i class="far fa-clock"></i>  <p>5 de septiembre al 4 de octubre de 2026<br>
//                                    Sábado, 20:00 horas y domingo, 19:00 horas</p>
//   <i class="fas fa-tag"></i>    <p>$ 15.000 general<br>$ 13.000 Tarjeta Vecino</p>
//   <i class="fa fa-map"></i>     <p>Nuestra Señora del Rosario 30</p>
//
// The venue is not in the page at all; it is the post's own WordPress category
// ("Centro Artesanal Los Dominicos"), which is also how the site itself files
// them. Genre categories on this site are written with a leading "#".

import { PAST_GRACE_MS, endOfSantiagoDay, parseSpanishDateRange } from './dates';
import { decodeEntities, htmlText, metaContent, parseClpAmount } from './html';
import { fetchJsonTolerantOfChain, fetchTextTolerantOfChain, mapLimit } from './http';
import type { ScrapedShow, TheaterScraper } from './types';

const CLC_ORIGIN = 'https://www.culturallascondes.cl';
const POSTS_ENDPOINT = `${CLC_ORIGIN}/wp-json/wp/v2/posts?per_page=40&orderby=date&order=desc`;
const CATEGORIES_ENDPOINT = `${CLC_ORIGIN}/wp-json/wp/v2/categories?per_page=100`;

const DETAIL_CONCURRENCY = 4;

/** The corporation's venues, as the site's own category slugs name them. */
const VENUE_SLUGS = new Set([
  'centro-cultural-las-condes',
  'centro-artesanal-los-dominicos',
  'santa-rosa-de-apoquindo',
  'museo-interactivo-las-condes',
  'mui',
  'biblioteca',
]);

interface WpCategory {
  id: number;
  slug: string;
  name: string;
}

interface WpPost {
  id: number;
  link: string;
  title?: { rendered?: string };
  excerpt?: { rendered?: string };
  categories?: number[];
}

/** The `<p>` of the message box whose icon matches, as plain text. */
export function messageBox(html: string, icon: string): string | null {
  const re = new RegExp(
    `<div class="vc_message_box-icon"><i class="[^"]*\\b${icon}\\b[^"]*"[^>]*></i></div>([\\s\\S]*?)</div>`,
    'i'
  );
  const block = html.match(re)?.[1];
  if (!block) return null;
  const text = htmlText(block).trim();
  return text || null;
}

/** "Sábado, 20:00 horas y domingo, 19:00 horas" — the first function's time. */
export function clcTime(text: string): { hour: number; minute: number } | null {
  const m = text.match(/(\d{1,2})[:.](\d{2})/);
  if (!m) return null;
  const hour = +m[1];
  const minute = +m[2];
  return hour > 23 || minute > 59 ? null : { hour, minute };
}

export function clcShowFromPage(
  html: string,
  post: WpPost,
  venue: string | null,
  category: string | null,
  now = Date.now()
): ScrapedShow | null {
  const title =
    decodeEntities(html.match(/<h1 class="post-title">([\s\S]*?)<\/h1>/i)?.[1] ?? '') ||
    decodeEntities(post.title?.rendered ?? '');
  if (!title) return null;

  // No clock box means the post is an announcement, a call for entries or a
  // standing service — not something with a date to turn up for.
  const when = messageBox(html, 'fa-clock');
  if (!when) return null;

  const time = clcTime(when);
  const { startsAt, endsAt } = parseSpanishDateRange(when, {
    hour: time?.hour,
    minute: time?.minute,
    now,
  });
  if (!startsAt) return null;
  // The REST index reaches back over the whole archive; a run that has already
  // closed is not a listing.
  const closes = endsAt ?? (time ? startsAt : endOfSantiagoDay(startsAt));
  if (closes.getTime() < now - PAST_GRACE_MS) return null;

  const priceBox = messageBox(html, 'fa-tag');
  // "$ 15.000 general" — the first amount printed is general admission; the
  // ones after it are the resident and senior discounts.
  const amount = priceBox ? parseClpAmount(priceBox.match(/\$\s?[\d.,]+/)?.[0] ?? '') : null;

  return {
    externalId: post.link,
    title,
    description: decodeEntities(post.excerpt?.rendered ?? '') || metaContent(html, 'og:description'),
    startsAt,
    endsAt,
    venue: venue ?? messageBox(html, 'fa-map'),
    category,
    priceText: priceBox ? priceBox.split('\n')[0].trim() : null,
    priceCents: amount != null ? Math.round(amount) : null,
    currency: 'CLP',
    sourceUrl: post.link,
    imageUrl: metaContent(html, 'og:image') ?? null,
  };
}

export const culturalLasCondesScraper: TheaterScraper = {
  key: 'culturallascondes',
  async fetchShows() {
    const [categories, posts] = await Promise.all([
      fetchJsonTolerantOfChain<WpCategory[]>(CATEGORIES_ENDPOINT, { timeoutMs: 25000 }).catch(() => []),
      fetchJsonTolerantOfChain<WpPost[]>(POSTS_ENDPOINT, { timeoutMs: 25000 }),
    ]);
    const byId = new Map(categories.map((c) => [c.id, c]));

    const now = Date.now();
    const shows: ScrapedShow[] = [];
    await mapLimit(posts, DETAIL_CONCURRENCY, async (post) => {
      if (!post?.link) return;
      const named = (post.categories ?? [])
        .map((id) => byId.get(id))
        .filter((c): c is WpCategory => c != null);
      const venue = named.find((c) => VENUE_SLUGS.has(c.slug))?.name ?? null;
      // Genre categories are written "#artes escénicas"; the hash is the site's
      // marker for them, not part of the label.
      const genre = named.find((c) => c.name.startsWith('#'))?.name.slice(1).trim() ?? null;
      try {
        const show = clcShowFromPage(
          await fetchTextTolerantOfChain(post.link, { timeoutMs: 25000 }),
          post,
          venue,
          genre,
          now
        );
        if (show) shows.push(show);
      } catch {
        // One post page that would not open never hides the rest.
      }
    });

    return shows;
  },
};
