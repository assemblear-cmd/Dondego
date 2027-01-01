import { createHash, randomBytes } from 'node:crypto';

import type { Prisma, StoryDraft } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { STICKER_HEIGHT } from '@/lib/instagram/storrito';
import { STORY_PHONE_UI } from '@/lib/instagram/story-phone-ui';

// Publishing a story with a link sticker from the owner's own phone.
//
// The sticker exists only in the Instagram app, and a draft inside that app
// cannot be made from outside. So the poster leaves its draft here, and a small
// app on the phone (apps/story-phone) takes it, puts it into Instagram, adds the
// sticker and shares it. A draft the phone does not take in time goes out
// through the API instead, with the address written in the picture.

/** How long the phone has: a story made at night waits for the morning. */
export const DRAFT_HOURS = 8;
/** How long one attempt may take. */
const LEASE_MINUTES = 5;
/** Instagram does not change between attempts, so a third would fail as well. */
export const MAX_ATTEMPTS = 2;
/** The phone calls every hour. One silent for this long is off or broken. */
const SILENT_HOURS = 24;
/** How long a shared story may take to show up on the account. */
const UPLOAD_MINUTES = 15;
/** A draft nobody could publish by then is old news. */
const STALE_HOURS = 24;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Connects a phone in place of the one before, and returns its only key. */
export async function connectStoryPhone(now = new Date()): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await prisma.$transaction([
    prisma.storyPhone.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } }),
    prisma.storyPhone.create({ data: { tokenHash: hashToken(token) } }),
  ]);
  return token;
}

export async function disconnectStoryPhone(now = new Date()): Promise<void> {
  await prisma.storyPhone.updateMany({ where: { revokedAt: null }, data: { revokedAt: now } });
}

/** Whether the request comes from the connected phone, which is then noted as seen. */
export async function isStoryPhone(authorization: string | null, now = new Date()): Promise<boolean> {
  const token = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(authorization ?? '')?.[1];
  if (!token) return false;
  const { count } = await prisma.storyPhone.updateMany({
    where: { tokenHash: hashToken(token), revokedAt: null },
    data: { lastSeenAt: now },
  });
  return count > 0;
}

/** `silent` when a phone is connected but has not called for a day. */
export async function storyPhoneState(now: Date): Promise<'none' | 'silent' | 'ready'> {
  const phone = await prisma.storyPhone.findFirst({ where: { revokedAt: null } });
  if (!phone) return 'none';
  const seen = phone.lastSeenAt?.getTime() ?? 0;
  return seen > now.getTime() - SILENT_HOURS * HOUR ? 'ready' : 'silent';
}

export type NewStoryDraft = {
  source: string;
  sourceId: string;
  account: string;
  title: string;
  startsAt: Date | null;
  imageUrl: string;
  plainImageUrl: string;
  link: { url: string; text: string };
  linkTop: number;
  rehearsal: boolean;
};

export async function queueStoryDraft({ link, ...draft }: NewStoryDraft, now: Date): Promise<void> {
  await prisma.storyDraft.create({
    data: {
      ...draft,
      linkUrl: link.url,
      linkText: link.text,
      expiresAt: new Date(now.getTime() + DRAFT_HOURS * HOUR),
    },
  });
}

const claimable = (now: Date): Prisma.StoryDraftWhereInput => ({
  status: 'waiting',
  attempts: { lt: MAX_ATTEMPTS },
  expiresAt: { gt: now },
  AND: [
    { OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
    { OR: [{ startsAt: null }, { startsAt: { gt: now } }] },
  ],
});

export const countStoryDrafts = (now = new Date()): Promise<number> =>
  prisma.storyDraft.count({ where: claimable(now) });

/** Hands the oldest draft to the phone, for it alone. */
export async function claimStoryDraft(now = new Date()) {
  const where = claimable(now);
  const drafts = await prisma.storyDraft.findMany({
    where,
    orderBy: { createdAt: 'asc' },
    take: 5,
  });
  for (const draft of drafts) {
    const { count } = await prisma.storyDraft.updateMany({
      where: { ...where, id: draft.id },
      data: {
        attempts: { increment: 1 },
        leaseUntil: new Date(now.getTime() + LEASE_MINUTES * MINUTE),
      },
    });
    if (count === 0) continue;
    return {
      id: draft.id,
      title: draft.title,
      account: draft.account,
      rehearsal: draft.rehearsal,
      imageUrl: draft.imageUrl,
      link: { url: draft.linkUrl, text: draft.linkText },
      linkTop: draft.linkTop,
      stickerHeight: STICKER_HEIGHT,
      ui: STORY_PHONE_UI,
    };
  }
  return null;
}

export type StoryPhoneReport =
  /** Everything is in place and the next tap makes the story public. */
  | { result: 'sharing' }
  /** A rehearsal got as far as that tap. */
  | { result: 'rehearsed' }
  | { result: 'failed'; error: string; screen?: string };

/**
 * Takes down what became of a draft. False when it is no longer the phone's, and
 * then the phone must not share it.
 */
export async function reportStoryDraft(
  id: string,
  report: StoryPhoneReport,
  now = new Date()
): Promise<boolean> {
  if (report.result === 'failed') {
    // After "sharing" the status stays: the account itself says what happened.
    const { count } = await prisma.storyDraft.updateMany({
      where: { id, status: { in: ['waiting', 'shared'] } },
      data: { leaseUntil: null, error: report.error, screen: report.screen ?? null },
    });
    return count > 0;
  }
  const rehearsal = report.result === 'rehearsed';
  const { count } = await prisma.storyDraft.updateMany({
    where: { id, status: 'waiting', leaseUntil: { gt: now }, rehearsal },
    data: rehearsal
      ? { status: 'rehearsed', leaseUntil: null, error: null, screen: null }
      : { status: 'shared', sharedAt: now, leaseUntil: null, error: null, screen: null },
  });
  return count > 0;
}

/** Adds the story to what the mirror remembers of the event. */
async function recordStory(
  { source, sourceId, account, title, startsAt }: StoryDraft,
  postedAt: Date
): Promise<void> {
  const post = await prisma.instagramPost.findFirst({
    where: { source, sourceId, account },
    orderBy: { postedAt: 'desc' },
  });
  if (!post) {
    await prisma.instagramPost.create({
      data: { source, sourceId, account, title, startsAt, surfaces: ['story'], postedAt },
    });
  } else if (!post.surfaces.includes('story')) {
    await prisma.instagramPost.update({
      where: { id: post.id },
      data: { surfaces: { push: 'story' } },
    });
  }
}

export type Settlement = {
  /** What became of each draft, for the run's log. */
  settled: string[];
  /** What the owner has to hear about. */
  problems: string[];
};

type SettleOptions = {
  now: Date;
  /** When each story now on the account went up. */
  recentStories: () => Promise<Date[]>;
  publishPlain: (draft: { title: string; plainImageUrl: string }) => Promise<void>;
};

/**
 * Closes the drafts the phone is done with. One it shared is looked for on the
 * account; one it did not manage, or did not take in time, goes out through the
 * API. No story is sent twice: a draft is marked as posted before it is sent.
 */
export async function settleStoryDrafts(options: SettleOptions): Promise<Settlement> {
  const result: Settlement = { settled: [], problems: [] };
  const drafts = await prisma.storyDraft.findMany({
    where: { rehearsal: false, status: { in: ['waiting', 'shared'] } },
    orderBy: { createdAt: 'asc' },
  });
  for (const draft of drafts) {
    try {
      await settle(draft, options, result);
    } catch (error) {
      // One draft must not stop the others, nor the post this run is here for.
      const message = error instanceof Error ? error.message : String(error);
      result.problems.push(`The story of "${draft.title}" is not settled: ${message}`);
    }
  }
  return result;
}

async function settle(
  draft: StoryDraft,
  { now, recentStories, publishPlain }: SettleOptions,
  { settled, problems }: Settlement
): Promise<void> {
  const name = `"${draft.title}"`;
  const why = draft.error ? `: ${draft.error}` : '.';

  if (draft.sharedAt) {
    const from = draft.sharedAt.getTime() - MINUTE;
    const until = draft.sharedAt.getTime() + UPLOAD_MINUTES * MINUTE;
    const up = (await recentStories()).find((at) => at.getTime() > from && at.getTime() < until);
    if (up) {
      await prisma.storyDraft.update({
        where: { id: draft.id },
        data: { status: 'posted', postedBy: 'phone' },
      });
      await recordStory(draft, up);
      settled.push(`${name} was posted by the phone`);
      return;
    }
    if (now.getTime() < until) return;
    problems.push(`The phone shared ${name}, but it is not on the account${why}`);
  } else {
    if (draft.leaseUntil && draft.leaseUntil > now) return;
    if (draft.attempts < MAX_ATTEMPTS && draft.expiresAt > now) return;
    // A phone that stayed locked is nobody's fault; one that got stuck will get
    // stuck on the next story too.
    if (draft.attempts > 0) problems.push(`The phone could not post ${name}${why}`);
  }

  const over = draft.startsAt !== null && draft.startsAt <= now;
  const stale = draft.createdAt.getTime() < now.getTime() - STALE_HOURS * HOUR;
  const { count } = await prisma.storyDraft.updateMany({
    // Unchanged since it was read, or the phone has just taken it.
    where: { id: draft.id, status: draft.status, updatedAt: draft.updatedAt },
    data: over || stale ? { status: 'dropped' } : { status: 'posted', postedBy: 'api' },
  });
  if (count === 0) return;
  if (over || stale) {
    settled.push(`${name} was dropped: ${over ? 'the event has begun' : 'it is a day old'}`);
    return;
  }
  try {
    await publishPlain(draft);
  } catch (error) {
    // Put back, for the next run to try.
    await prisma.storyDraft.update({
      where: { id: draft.id },
      data: { status: draft.status, postedBy: null },
    });
    throw error;
  }
  await recordStory(draft, now);
  settled.push(`${name} was posted without a sticker, because the phone did not post it`);
}
