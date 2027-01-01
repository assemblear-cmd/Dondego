import { PrismaClient } from '@prisma/client';

import {
  runInstagramPoster,
  type InstagramRunMode,
  type InstagramSurface,
} from '../src/lib/instagram/poster';
import { loadDotEnv } from './load-env';

// Runner for the Instagram poster. This is what
// .github/workflows/instagram-poster.yml executes.
//
//   npm run instagram:post                  # publish the feed post and the story
//   npm run instagram:post -- --rehearse    # everything except making it public
//   npm run instagram:post -- --dry-run     # caption and pictures only, no account
//   npm run instagram:post -- --feed-only   # or --story-only
//   npm run instagram:post -- --out=DIR     # keep a copy of the pictures

loadDotEnv();

const args = process.argv.slice(2);
const flags = new Set(args);

const mode: InstagramRunMode = flags.has('--dry-run')
  ? 'dry-run'
  : flags.has('--rehearse')
    ? 'rehearse'
    : 'publish';

const surfaces: InstagramSurface[] = flags.has('--feed-only')
  ? ['feed']
  : flags.has('--story-only')
    ? ['story']
    : ['feed', 'story'];

const artifactDir = args.find((arg) => arg.startsWith('--out='))?.slice('--out='.length);

async function main(): Promise<void> {
  const result = await runInstagramPoster({ mode, surfaces, artifactDir });
  const { selected } = result;

  console.log(`status:     ${result.status}`);
  if (result.reason) console.log(`reason:     ${result.reason}`);
  if (selected) {
    console.log(`selected:   ${selected.title}`);
    console.log(`  source:   ${selected.source}:${selected.id}`);
    console.log(`  tickets:  ${selected.ticketUrl}`);
    console.log(`  poster:   ${selected.imageUrl}`);
    console.log(`  channel:  posted at ${selected.channelPostedAt}`);
  }
  if (selected && surfaces.includes('story')) {
    const { label } = result;
    console.log(`story says: ${label ? `${label.title}, ${label.kind}` : 'nothing, the poster names the event'}`);
  }
  if (result.sticker) console.log(`story link: ${result.sticker}`);
  if (result.posted?.length) console.log(`posted:     ${result.posted.join(', ')}`);
  if (result.onPhone) console.log('story:      left for the phone to post');
  for (const line of result.settled) console.log(`earlier:    ${line}`);
  for (const warning of result.warnings) console.log(`warning:    ${warning}`);
  if (result.caption) console.log(`\n--- caption ---\n${result.caption}\n---------------`);

  // GitHub mails the owner about a failed run, which is the only way anyone
  // finds out.
  if (result.failed) process.exitCode = 1;
}

const prisma = new PrismaClient();

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
