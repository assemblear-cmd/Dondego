import { PrismaClient } from '@prisma/client';

import { getChat, getMe, readTelegramCredentials } from '../src/lib/telegram/client';
import { runTelegramPoster } from '../src/lib/telegram/poster';

// Runner for the Telegram poster. This is also what the 6-hourly schedule in
// .github/workflows/telegram-poster.yml executes on its runner, so a dry run
// here is an honest preview of what the channel will get.
//
//   npm run telegram:post -- --dry-run   # pick and render, post nothing
//   npm run telegram:post                # publish one poster
//   npm run telegram:post -- --check     # verify the bot reaches the channel

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run') || args.has('--dryRun');
const checkOnly = args.has('--check');

async function preflight(): Promise<void> {
  const credentials = readTelegramCredentials();
  const me = await getMe(credentials);
  const chat = await getChat(credentials);
  console.log(`bot:     @${me.username ?? me.first_name} (id ${me.id})`);
  console.log(`channel: ${chat.title ?? credentials.chatId} (${chat.type}, id ${chat.id})`);
}

async function main(): Promise<void> {
  if (checkOnly) {
    await preflight();
    return;
  }

  const result = await runTelegramPoster({ dryRun });

  if (result.status === 'skipped') {
    console.log(`skipped: ${result.reason}`);
    return;
  }

  const { selected } = result;
  console.log(`status:     ${result.status}`);
  console.log(`candidates: ${result.candidateCount}`);
  console.log(`selected:   ${selected?.title}`);
  console.log(`  source:   ${selected?.source}:${selected?.id}`);
  console.log(`  venue:    ${selected?.venue ?? '(none)'}`);
  console.log(`  starts:   ${selected?.startsAt ?? '(undated)'}`);
  console.log(
    `  priority: ${selected?.priority}${selected?.isThisWeekend ? ' (this weekend)' : ''}`
  );
  console.log(`  tickets:  ${selected?.ticketUrl}`);
  console.log(`  poster:   ${selected?.imageUrl ?? '(none)'}`);

  if (result.messageId) console.log(`message:    ${result.messageId} (${result.mode})`);
  for (const warning of result.warnings ?? []) console.log(`warning:    ${warning}`);

  console.log('\n--- caption ---');
  console.log(result.caption);
  console.log('---------------');

  if (result.upNext?.length) {
    console.log('\nup next:');
    for (const title of result.upNext) console.log(`  · ${title}`);
  }
}

const prisma = new PrismaClient();

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
