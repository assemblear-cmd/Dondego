import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { prisma } from '@/lib/prisma';
import { feedImage, storyImage } from '@/lib/instagram/frame';
import { buildInstagramCaption } from '@/lib/instagram/format';
import {
  createInstagramApi,
  readInstagramConfig,
  type InstagramApi,
  type InstagramConfig,
  type InstagramSurface,
} from '@/lib/instagram/graph';
import { hostImages, readHostingConfig } from '@/lib/instagram/hosting';
import { postAddress } from '@/lib/instagram/link';
import { downloadPoster } from '@/lib/instagram/media';
import {
  MIRROR_WINDOW_HOURS,
  isThisWeekend,
  pickMirrorTarget,
  postOnAccount,
  type AccountPost,
  type MirrorRow,
} from '@/lib/instagram/mirror';
import { readPosterText, saysWhatItIs } from '@/lib/instagram/poster-text';
import {
  StorritoError,
  createStorrito,
  readStorritoConfig,
  type LinkedStory,
  type Storrito,
} from '@/lib/instagram/storrito';
import { storyLabel, type StoryLabel } from '@/lib/instagram/story-label';
import {
  queueStoryDraft,
  settleStoryDrafts,
  storyPhoneState,
  type Settlement,
} from '@/lib/instagram/story-phone';
import { cleanDescription, ticketLabel, type PosterEvent } from '@/lib/poster/event';
import { loadPosterEvent } from '@/lib/poster/source';

// The Instagram half of the poster agent.
//
// It does not pick events. The Telegram channel picks them — that pipeline
// already encodes what "the next poster" means (this weekend first, then by
// how soon, nothing repeated inside a week), and running a second, independent
// selection would put two different events on the two channels on the same
// day. So this mirrors: whatever went out on the channel and has not been
// carried over yet is what gets posted here.

export type { InstagramSurface };

export const ALL_SURFACES: InstagramSurface[] = ['feed', 'story'];

/**
 * - `publish` puts the post on the account.
 * - `rehearse` does everything up to the call that would make it public: the
 *   token, the hosting and Instagram's own reading of the pictures are all
 *   exercised, and nothing appears on the account or in the database.
 * - `dry-run` picks an event, writes the caption and the pictures, and talks to
 *   neither Instagram nor GitHub.
 */
export type InstagramRunMode = 'publish' | 'rehearse' | 'dry-run';

export type InstagramRunResult = {
  status: 'posted' | 'rehearsed' | 'dry-run' | 'skipped' | 'queued';
  reason?: string;
  selected?: {
    source: string;
    id: string;
    title: string;
    ticketUrl: string;
    imageUrl: string | null;
    /** When the channel published it — this run is the mirror of that post. */
    channelPostedAt: string;
  };
  caption?: string;
  /** What the story says below a poster that does not name its event. */
  label?: StoryLabel | null;
  /** Where the story's link sticker leads, when the story has one. */
  sticker?: string | null;
  /** Surfaces that actually landed. */
  posted?: InstagramSurface[];
  /** The story is waiting for the phone to post it. */
  onPhone?: boolean;
  /** What became of the stories earlier runs left for the phone. */
  settled: string[];
  warnings: string[];
  /** The run did not do all it set out to; the schedule has to notice. */
  failed: boolean;
};

export type InstagramRunOptions = {
  now?: Date;
  mode?: InstagramRunMode;
  surfaces?: InstagramSurface[];
  /** Where to leave a copy of the pictures. */
  artifactDir?: string;
  /** Tests replace everything that leaves the machine. */
  config?: InstagramConfig;
  api?: InstagramApi;
  download?: (url: string) => Promise<Buffer>;
  readText?: (poster: Buffer) => Promise<string[]>;
  host?: (files: { name: string; bytes: Buffer }[]) => Promise<string[]>;
  storrito?: Storrito;
};

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function loadMirrorState(
  now: Date,
  surfaces: InstagramSurface[]
): Promise<{
  channelPosts: MirrorRow[];
  mirrored: Set<string>;
}> {
  const cutoff = new Date(now.getTime() - MIRROR_WINDOW_HOURS * 3_600_000);
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [channelPosts, instagramPosts, drafts] = await Promise.all([
    prisma.telegramPost.findMany({
      where: { postedAt: { gte: cutoff } },
      select: { source: true, sourceId: true, title: true, startsAt: true, postedAt: true },
      orderBy: { postedAt: 'desc' },
    }),
    // Reaches further back than the window on purpose: an event mirrored eight
    // days ago must not come round again just because the window moved. Only the
    // surfaces asked for count, so a story that failed can be sent on its own.
    prisma.instagramPost.findMany({
      where: {
        postedAt: { gte: since },
        surfaces: { hasSome: surfaces },
      },
      select: { source: true, sourceId: true },
    }),
    // A story on its way through the phone is not on the account yet.
    surfaces.includes('story')
      ? prisma.storyDraft.findMany({
          where: { createdAt: { gte: since }, rehearsal: false },
          select: { source: true, sourceId: true },
        })
      : [],
  ]);
  return {
    channelPosts,
    mirrored: new Set(
      [...instagramPosts, ...drafts].map((row) => `${row.source}:${row.sourceId}`)
    ),
  };
}

/**
 * Marks as mirrored every channel post the account already carries without the
 * mirror having recorded it: put up by hand, or published by a run that died
 * before it wrote its row.
 *
 * They are written down, not just skipped, because /ig lists the account's
 * posts from the same table, and a reader who came from one of these has to
 * find it there too.
 */
async function recordPostsOnAccount(
  channelPosts: MirrorRow[],
  mirrored: Set<string>,
  posts: AccountPost[],
  { username, dryRun }: { username: string; dryRun: boolean }
): Promise<void> {
  for (const { source, sourceId } of channelPosts) {
    const key = `${source}:${sourceId}`;
    if (mirrored.has(key)) continue;
    const event = await loadPosterEvent(source, sourceId);
    const post = event && postOnAccount(event, posts);
    if (!post) continue;
    mirrored.add(key);
    if (dryRun) continue;
    await prisma.instagramPost.create({
      data: {
        source,
        sourceId,
        account: username,
        surfaces: ['feed'],
        title: event.title,
        startsAt: event.startsAt,
        postedAt: post.postedAt,
      },
    });
  }
}

/**
 * What the story has to say for the poster, or null when the poster says it.
 *
 * A poster that could not be read is taken for a silent one: a name written
 * twice is a blemish, and a photograph nobody can place is a wasted story.
 */
async function labelFor(
  event: PosterEvent,
  poster: Buffer,
  readText: (poster: Buffer) => Promise<string[]>,
  warnings: string[]
): Promise<StoryLabel | null> {
  try {
    if (saysWhatItIs(await readText(poster), event.title)) return null;
  } catch (error) {
    warnings.push(`The poster could not be read, so the story names the event: ${messageOf(error)}`);
  }
  return storyLabel(event);
}

/** Storrito when it is set up; without it a story has no sticker. */
function storritoFromEnv(): Storrito | null {
  const config = readStorritoConfig();
  return config && createStorrito(config);
}

/** The event's own page at the seller, as a link sticker takes it. */
function stickerLink(event: PosterEvent): LinkedStory['link'] | null {
  if (!/^https?:/i.test(event.ticketUrl) || !URL.canParse(event.ticketUrl)) return null;
  return { url: new URL(event.ticketUrl).href, text: ticketLabel(event) };
}

/**
 * Publishes one event to Instagram, mirroring the Telegram channel.
 *
 * The feed post goes first and the first failure stops the run. If it was the
 * feed post, nothing is recorded and the next run tries the event again; if it
 * was the story, the feed post is recorded and never repeated.
 */
export async function runInstagramPoster(
  options: InstagramRunOptions = {}
): Promise<InstagramRunResult> {
  const now = options.now ?? new Date();
  const mode = options.mode ?? 'publish';
  const surfaces = options.surfaces ?? ALL_SURFACES;
  const download = options.download ?? downloadPoster;
  const readText = options.readText ?? readPosterText;
  const storrito = surfaces.includes('story') ? (options.storrito ?? storritoFromEnv()) : null;
  const warnings: string[] = [];
  let { settled, problems }: Settlement = { settled: [], problems: [] };
  let phone: Awaited<ReturnType<typeof storyPhoneState>> = 'none';

  // The account comes first, so a dead token is reported on the next run
  // rather than on the next run that happens to have something to post.
  let account: { api: InstagramApi; id: string; username: string } | null = null;
  let accountPosts: AccountPost[] = [];
  if (mode !== 'dry-run') {
    const config = options.config ?? readInstagramConfig();
    const api = options.api ?? createInstagramApi(config);
    account = { api, id: await api.accountId(), username: config.username };
    accountPosts = await api.recentPosts(account.id);

    if (surfaces.includes('story')) {
      const { id } = account;
      if (!storrito) phone = await storyPhoneState(now);
      if (mode === 'publish') {
        ({ settled, problems } = await settleStoryDrafts({
          now,
          recentStories: () => api.recentStories(id),
          publishPlain: async ({ title, plainImageUrl }) =>
            api.publish(
              id,
              await api.prepare(id, 'story', {
                imageUrl: plainImageUrl,
                caption: '',
                altText: `Afiche de ${cleanDescription(title)}`,
              })
            ),
        }));
        warnings.push(...problems);
      }
    }
  }

  const { channelPosts, mirrored } = await loadMirrorState(now, surfaces);
  // A run for the story alone is after exactly the events the feed already has.
  if (account && surfaces.includes('feed')) {
    await recordPostsOnAccount(channelPosts, mirrored, accountPosts, {
      username: account.username,
      dryRun: mode !== 'publish',
    });
  }

  // The newest channel post wins, but one that cannot be carried over must not
  // hold up the ones behind it. A rehearsal is public to nobody, so with nothing
  // left to carry over it rehearses with an event that is already there.
  const tried = new Set<string>();
  for (;;) {
    const target =
      pickMirrorTarget(channelPosts, mirrored, now) ??
      (mode === 'rehearse' ? pickMirrorTarget(channelPosts, tried, now) : null);
    if (!target) {
      return {
        status: 'skipped',
        reason:
          channelPosts.length === 0
            ? `The channel has published nothing in the last ${MIRROR_WINDOW_HOURS} hours.`
            : 'Nothing the channel published recently is left to mirror.',
        settled,
        warnings,
        failed: warnings.length > 0,
      };
    }
    mirrored.add(`${target.source}:${target.sourceId}`);
    tried.add(`${target.source}:${target.sourceId}`);

    // Null once the cleanup job has removed an event that is over.
    const event = await loadPosterEvent(target.source, target.sourceId);
    if (!event) continue;

    let files: { name: string; bytes: Buffer }[];
    let label: StoryLabel | null = null;
    const link = storrito || phone === 'ready' ? stickerLink(event) : null;
    let linkTop = 0;
    try {
      if (!event.imageUrl) throw new Error('the event has no poster');
      const poster = await download(event.imageUrl);
      if (surfaces.includes('story')) label = await labelFor(event, poster, readText, warnings);
      files = await Promise.all(
        surfaces.map(async (surface) => ({
          name: `${surface}.jpg`,
          bytes: await (surface === 'feed'
            ? feedImage(poster)
            : storyImage(poster, { address: postAddress(event.id), label }).then(
                ({ image }) => image
              )),
        }))
      );
      // Beside the plain story, which is what goes out if the sticker cannot.
      if (link) {
        const linked = await storyImage(poster, { address: null, label });
        files.push({ name: 'story-link.jpg', bytes: linked.image });
        linkTop = linked.linkTop;
      }
    } catch (error) {
      warnings.push(`"${event.title}" was passed over: ${messageOf(error)}`);
      continue;
    }

    if (options.artifactDir) {
      mkdirSync(options.artifactDir, { recursive: true });
      for (const { name, bytes } of files) writeFileSync(join(options.artifactDir, name), bytes);
    }

    const caption = buildInstagramCaption(event, { isThisWeekend: isThisWeekend(event, now) });
    const picked = {
      selected: {
        source: event.source,
        id: event.id,
        title: event.title,
        ticketUrl: event.ticketUrl,
        imageUrl: event.imageUrl,
        channelPostedAt: target.postedAt.toISOString(),
      },
      caption,
      label,
      settled,
      warnings,
    };
    if (!account) return { status: 'dry-run', ...picked, failed: false };

    const { api, id: accountId } = account;
    const host = options.host ?? ((images) => hostImages(images, readHostingConfig()));
    const urls = await host(files);

    const posted: InstagramSurface[] = [];
    let sticker: string | null = null;
    let onPhone = false;
    let failed = problems.length > 0;
    if (phone === 'silent') {
      failed = true;
      warnings.push(
        'The phone has not called for a day, so the story has no link sticker. Is it on, and its app allowed?'
      );
    }
    for (const [index, surface] of surfaces.entries()) {
      if (surface === 'story' && storrito && link) {
        const story = { imageUrl: urls[surfaces.length], link, linkTop };
        try {
          if (mode === 'rehearse') {
            warnings.push(...(await storrito.draft(event.title, story)));
          } else {
            warnings.push(...(await storrito.publish(account.username, story)));
            posted.push('story');
          }
          sticker = link.url;
          continue;
        } catch (error) {
          // The run fails even though the plain story follows: the usual cause
          // is that Storrito has to be signed in to the account again.
          failed = true;
          warnings.push(`story has no link sticker: ${messageOf(error)}`);
          if (!(error instanceof StorritoError) || error.mayHavePosted) {
            warnings.push('story may be up all the same, so it was not sent again: check the account.');
            break;
          }
        }
      }
      if (surface === 'story' && phone === 'ready' && link) {
        try {
          await queueStoryDraft(
            {
              source: event.source,
              sourceId: event.id,
              account: account.username,
              title: event.title,
              startsAt: event.startsAt,
              imageUrl: urls[surfaces.length],
              plainImageUrl: urls[index],
              link,
              linkTop,
              rehearsal: mode === 'rehearse',
            },
            now
          );
          onPhone = true;
          sticker = link.url;
        } catch (error) {
          // Not sent another way: the draft may have been stored all the same.
          failed = true;
          warnings.push(`story could not be left for the phone: ${messageOf(error)}`);
        }
        continue;
      }
      try {
        const container = await api.prepare(accountId, surface, {
          imageUrl: urls[index],
          caption,
          altText: `Afiche de ${cleanDescription(event.title)}`,
        });
        if (mode === 'rehearse') continue;
        await api.publish(accountId, container);
        posted.push(surface);
      } catch (error) {
        // Not thrown: a feed post that already landed still has to be recorded.
        failed = true;
        warnings.push(`${surface} failed: ${messageOf(error)}`);
        break;
      }
    }

    if (mode === 'rehearse') return { status: 'rehearsed', ...picked, sticker, onPhone, failed };
    if (posted.length === 0) {
      if (onPhone) return { status: 'queued', ...picked, sticker, onPhone, failed };
      return { status: 'skipped', reason: 'Nothing was published.', ...picked, failed };
    }

    // Recorded only after Instagram accepted it, so a failed run never marks
    // the event as mirrored.
    await prisma.instagramPost.create({
      data: {
        source: event.source,
        sourceId: event.id,
        account: account.username,
        surfaces: posted,
        title: event.title,
        startsAt: event.startsAt,
      },
    });
    return { status: 'posted', ...picked, sticker, posted, onPhone, failed };
  }
}
