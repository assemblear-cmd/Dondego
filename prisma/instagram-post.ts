import { PrismaClient } from '@prisma/client';

import { landOnFeed, openInstagram } from '../src/lib/instagram/browser';
import { runInstagramPoster, type InstagramSurface } from '../src/lib/instagram/poster';
import { isSessionExpired, readInstagramSession } from '../src/lib/instagram/session';
import { loadDotEnv } from './load-env';

// Runner for the Instagram poster. This is what the schedule in
// .github/workflows/instagram-poster.yml executes, so a dry run here is an
// honest preview of what the account will get.
//
//   npm run instagram:post -- --dry-run      # pick and render the text, open nothing
//   npm run instagram:post -- --render-only  # also render the two images, post nothing
//   npm run instagram:post                   # publish the feed post and the story
//   npm run instagram:post -- --feed-only    # or just one of them
//   npm run instagram:post -- --check        # verify the saved session still signs in

loadDotEnv();

const args = process.argv.slice(2);
const flags = new Set(args.filter((arg) => arg.startsWith('--')));
const valueOf = (name: string): string | undefined =>
  args.find((arg) => arg.startsWith(`${name}=`))?.split('=').slice(1).join('=');

const dryRun = flags.has('--dry-run') || flags.has('--dryRun');
const renderOnly = flags.has('--render-only');
const checkOnly = flags.has('--check');
const headless = flags.has('--headless');
const seed = valueOf('--seed') ? Number(valueOf('--seed')) : undefined;
const artifactDir = valueOf('--out');

const surfaces: InstagramSurface[] = flags.has('--feed-only')
  ? ['feed']
  : flags.has('--story-only')
    ? ['story']
    : ['feed', 'story'];

async function preflight(): Promise<void> {
  const session = readInstagramSession();
  console.log(`account: @${session.username}`);
  console.log(
    `session: expires ${session.expiresAt?.toISOString() ?? '(session cookie, no date)'}` +
      `${isSessionExpired(session) ? ' — EXPIRED' : ''}`
  );

  const browserSession = await openInstagram({ session, headless, seed });
  try {
    await landOnFeed(browserSession, session.username);
    console.log('signed in: yes — the saved session still works.');
  } finally {
    await browserSession.close();
  }
}

async function main(): Promise<void> {
  if (checkOnly) {
    await preflight();
    return;
  }

  const result = await runInstagramPoster({
    dryRun,
    renderOnly,
    surfaces,
    headless,
    seed,
    artifactDir,
  });

  if (result.status === 'skipped' && !result.selected) {
    console.log(`skipped: ${result.reason}`);
    return;
  }

  const { selected } = result;
  console.log(`status:     ${result.status}`);
  console.log(`selected:   ${selected?.title}`);
  console.log(`  source:   ${selected?.source}:${selected?.id}`);
  console.log(`  venue:    ${selected?.venue ?? '(none)'}`);
  console.log(`  starts:   ${selected?.startsAt ?? '(undated)'}`);
  console.log(`  weekend:  ${selected?.isThisWeekend ? 'yes' : 'no'}`);
  console.log(`  tickets:  ${selected?.ticketUrl}`);
  console.log(`  poster:   ${selected?.imageUrl ?? '(none)'}`);
  console.log(`  channel:  posted at ${selected?.channelPostedAt}`);

  if (result.posted?.length) console.log(`posted:     ${result.posted.join(', ')}`);
  for (const warning of result.warnings ?? []) console.log(`warning:    ${warning}`);
  for (const artifact of result.artifacts ?? []) console.log(`artifact:   ${artifact}`);

  console.log('\n--- caption ---');
  console.log(result.caption);
  console.log('---------------');

  if (result.storyCard) {
    console.log('\n--- story card ---');
    for (const line of [
      result.storyCard.banner,
      result.storyCard.title,
      result.storyCard.place,
      result.storyCard.when,
      result.storyCard.price,
      result.storyCard.callToAction,
    ]) {
      if (line) console.log(`  ${line}`);
    }
    console.log('------------------');
  }

  // A run that picked an event and published none of it is a failure, even
  // though it left the database untouched: the schedule has to notice.
  if (result.status === 'skipped') process.exitCode = 1;
}

const prisma = new PrismaClient();

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
