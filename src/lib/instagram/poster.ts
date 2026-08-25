import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { prisma } from '@/lib/prisma';
import {
  MIRROR_WINDOW_HOURS,
  alreadyPostedToday,
  isThisWeekend,
  pickMirrorTarget,
  type MirrorRow,
} from '@/lib/instagram/mirror';
import { loadPosterEvent } from '@/lib/poster/source';
import {
  accountHandle,
  buildInstagramCaption,
  buildStoryCard,
  type StoryCard,
} from '@/lib/instagram/format';
import {
  landOnFeed,
  openInstagram,
  openRenderBrowser,
  type BrowserSession,
} from '@/lib/instagram/browser';
import { idle, jitter } from '@/lib/instagram/human';
import { downloadPoster } from '@/lib/instagram/media';
import { renderCard } from '@/lib/instagram/render';
import {
  captureFailure,
  confirmOnProfile,
  newestPostId,
  publishFeedPost,
  publishStory,
} from '@/lib/instagram/publish';
import { readInstagramSession, type InstagramSession } from '@/lib/instagram/session';

// The Instagram half of the poster agent.
//
// It does not pick events. The Telegram channel picks them — that pipeline
// already encodes what "the next poster" means (this weekend first, then by
// how soon, nothing repeated inside a week), and running a second, independent
// selection would put two different events on the two channels on the same
// day. So this mirrors: whatever went out on the channel and has not been
// carried over yet is what gets posted here.

export type InstagramSurface = 'feed' | 'story';

export const ALL_SURFACES: InstagramSurface[] = ['feed', 'story'];

export type InstagramRunResult = {
  status: 'posted' | 'dry-run' | 'skipped';
  reason?: string;
  selected?: {
    source: string;
    id: string;
    title: string;
    venue: string | null;
    startsAt: string | null;
    ticketUrl: string;
    imageUrl: string | null;
    isThisWeekend: boolean;
    /** When the channel published it — this run is the mirror of that post. */
    channelPostedAt: string;
  };
  caption?: string;
  storyCard?: StoryCard;
  /** Surfaces that actually landed. */
  posted?: InstagramSurface[];
  warnings?: string[];
  /** Files left behind for inspection: rendered cards, failure screenshots. */
  artifacts?: string[];
};

export type InstagramRunOptions = {
  now?: Date;
  dryRun?: boolean;
  surfaces?: InstagramSurface[];
  session?: InstagramSession;
  headless?: boolean;
  seed?: number;
  /** Where rendered cards and failure screenshots go. */
  artifactDir?: string;
  /**
   * Keeps the rendered cards without opening a browser. Used by `--render-only`
   * to eyeball what would be posted.
   */
  renderOnly?: boolean;
};

async function loadMirrorState(now: Date): Promise<{
  channelPosts: MirrorRow[];
  mirrored: Set<string>;
  lastPostedAt: Date | null;
}> {
  const cutoff = new Date(now.getTime() - MIRROR_WINDOW_HOURS * 3_600_000);
  const [channelPosts, instagramPosts] = await Promise.all([
    prisma.telegramPost.findMany({
      where: { postedAt: { gte: cutoff } },
      select: { source: true, sourceId: true, title: true, startsAt: true, postedAt: true },
      orderBy: { postedAt: 'desc' },
    }),
    // Reaches further back than the window on purpose: an event mirrored eight
    // days ago must not come round again just because the window moved.
    prisma.instagramPost.findMany({
      where: { postedAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } },
      select: { source: true, sourceId: true, postedAt: true },
    }),
  ]);

  // Max rather than a fourth query: the 30-day read already has the timestamps,
  // and anything older than that cannot be today.
  const lastPostedAt = instagramPosts.reduce<Date | null>(
    (latest, row) => (latest && latest >= row.postedAt ? latest : row.postedAt),
    null
  );

  return {
    channelPosts,
    mirrored: new Set(instagramPosts.map((row) => `${row.source}:${row.sourceId}`)),
    lastPostedAt,
  };
}

/**
 * Publishes one event to Instagram, mirroring the Telegram channel.
 *
 * The surfaces are attempted in order and recorded individually: a story that
 * fails after the feed post landed leaves the feed post recorded, a warning in
 * the result, and a non-zero exit — it never re-posts the feed on the next run.
 */
export async function runInstagramPoster(
  options: InstagramRunOptions = {}
): Promise<InstagramRunResult> {
  const now = options.now ?? new Date();
  const surfaces = options.surfaces ?? ALL_SURFACES;
  const warnings: string[] = [];
  const artifacts: string[] = [];

  const { channelPosts, mirrored, lastPostedAt } = await loadMirrorState(now);

  // Checked before anything is picked: the channel fires this run four times a
  // day and only the first of them is allowed to publish.
  if (alreadyPostedToday(lastPostedAt, now)) {
    return {
      status: 'skipped',
      reason: 'Instagram has already had a post today. One a day is the limit.',
    };
  }

  const target = pickMirrorTarget(channelPosts, mirrored, now);

  if (!target) {
    return {
      status: 'skipped',
      reason:
        channelPosts.length === 0
          ? `The channel has published nothing in the last ${MIRROR_WINDOW_HOURS} hours.`
          : 'Everything the channel published recently has already been mirrored, or has started.',
    };
  }

  const event = await loadPosterEvent(target.source, target.sourceId);
  if (!event) {
    return {
      status: 'skipped',
      reason:
        `"${target.title}" is no longer in the database — it was cleaned up after the channel ` +
        'posted it. Nothing to mirror.',
    };
  }

  const weekend = isThisWeekend(event, now);
  const postOptions = { isThisWeekend: weekend, handle: accountHandle() };
  const caption = buildInstagramCaption(event, postOptions);
  const storyCard = buildStoryCard(event, postOptions);
  const selected = {
    source: event.source,
    id: event.id,
    title: event.title,
    venue: event.venue,
    startsAt: event.startsAt?.toISOString() ?? null,
    ticketUrl: event.ticketUrl,
    imageUrl: event.imageUrl,
    isThisWeekend: weekend,
    channelPostedAt: target.postedAt.toISOString(),
  };

  if (options.dryRun) {
    return { status: 'dry-run', selected, caption, storyCard };
  }

  // Read before opening anything: an expired session should fail in a second,
  // not after a browser start and a poster download. Rendering alone needs no
  // account, so `--render-only` never asks for one.
  const session = options.renderOnly ? null : options.session ?? readInstagramSession();

  let poster: string | null = null;
  if (event.imageUrl) {
    try {
      poster = (await downloadPoster(event.imageUrl)).dataUri;
    } catch (error) {
      warnings.push(
        `poster download failed (${error instanceof Error ? error.message : String(error)}); ` +
          'rendering the cards without it'
      );
    }
  } else {
    warnings.push('event has no poster image; rendering the cards without one');
  }

  const outDir = options.artifactDir ?? mkdtempSync(join(tmpdir(), 'dondego-instagram-'));

  if (!session) {
    const renderer = await openRenderBrowser();
    try {
      for (const surface of surfaces) {
        const outPath = join(outDir, `${surface}.jpg`);
        await renderCard(renderer.context, storyCard, {
          kind: surface === 'story' ? 'story' : 'feed',
          posterDataUri: poster,
          outPath,
        });
        artifacts.push(outPath);
      }
    } finally {
      await renderer.close();
    }
    return { status: 'dry-run', selected, caption, storyCard, warnings, artifacts };
  }

  const browserSession: BrowserSession = await openInstagram({
    session,
    headless: options.headless,
    seed: options.seed,
    now,
  });

  const posted: InstagramSurface[] = [];
  try {
    // Rendered in the posting context so the upload is a file this browser
    // just wrote — same as a person picking one off their own disk.
    const cards: Partial<Record<InstagramSurface, string>> = {};
    for (const surface of surfaces) {
      const outPath = join(outDir, `${surface}.jpg`);
      await renderCard(browserSession.context, storyCard, {
        kind: surface === 'story' ? 'story' : 'feed',
        posterDataUri: poster,
        outPath,
      });
      cards[surface] = outPath;
      artifacts.push(outPath);
    }

    await landOnFeed(browserSession, session.username);

    for (const surface of surfaces) {
      const imagePath = cards[surface];
      if (!imagePath) continue;

      if (surface !== surfaces[0]) {
        // Nobody posts to the feed and to their story in the same breath.
        await idle(browserSession.page, jitter(browserSession.rng, 25_000, 70_000));
        // And whatever the previous flow left on screen — a confirmation, a
        // half-closed dialog — is not where the next one can start from.
        await landOnFeed(browserSession, session.username);
      }

      try {
        // Read the grid before touching the composer, so "did a post appear"
        // is a question with a before and an after. Stories never reach the
        // grid, so they have only the toast to go on.
        const before =
          surface === 'feed' ? await newestPostId(browserSession.page, session.username) : null;
        if (surface === 'feed') await landOnFeed(browserSession, session.username);

        const result =
          surface === 'feed'
            ? await publishFeedPost(browserSession, { imagePath, caption })
            : await publishStory(browserSession, { imagePath });

        const landed =
          surface === 'feed'
            ? await confirmOnProfile(browserSession.page, session.username, before)
            : result.confirmed;

        // Recorded only against evidence. An unconfirmed surface is left
        // unrecorded on purpose: repeating a post that did go out is a
        // nuisance, but silently never posting is the failure that hides.
        if (landed) {
          posted.push(surface);
        } else {
          // No exception was thrown, so nothing else would leave a trace of
          // what the page looked like when it quietly did nothing.
          artifacts.push(
            ...(await captureFailure(browserSession.page, outDir, `${surface}-unconfirmed`))
          );
          warnings.push(
            `${surface}: nothing new appeared on the account, so this is not being recorded as ` +
              'posted. Check the profile — if it did go out, the next run will repeat it.'
          );
        }
      } catch (error) {
        artifacts.push(...(await captureFailure(browserSession.page, outDir, `${surface}-failed`)));
        warnings.push(
          `${surface} failed: ${error instanceof Error ? error.message : String(error)}`
        );
        // A feed post that landed is still worth recording, so keep going
        // rather than throwing out of the loop.
      }
    }
  } finally {
    await browserSession.close();
  }

  if (posted.length === 0) {
    return {
      status: 'skipped',
      reason: 'Nothing was published; see the warnings.',
      selected,
      caption,
      storyCard,
      warnings,
      artifacts,
    };
  }

  // Recorded only after Instagram accepted it, so a failed run never marks the
  // event as mirrored.
  await prisma.instagramPost.create({
    data: {
      source: event.source,
      sourceId: event.id,
      account: session.username,
      surfaces: posted,
      title: event.title,
      startsAt: event.startsAt,
    },
  });

  return { status: 'posted', selected, caption, storyCard, posted, warnings, artifacts };
}
