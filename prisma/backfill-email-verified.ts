import { prisma } from '../src/lib/prisma';

// One-off cutover for `User.emailVerifiedAt`.
//
//   npm run db:backfill-email-verified
//
// The column arrives NULL for every account that already exists, and NULL now
// means "may not claim guest purchases made with this address". Left that way,
// the cutover would take their own tickets away from real buyers who checked
// out as a guest and registered afterwards — the very flow the verification
// rule exists to protect. At the cutover there is nothing in the data that
// tells such a buyer apart from a squatter, and breaking real access is the
// certain harm, so every existing account is grandfathered and only
// registrations from here on have to confirm.
//
// Stamped with `createdAt` rather than "now", so the row records when the
// account was trusted instead of when this script happened to run.

async function main() {
  const pending = await prisma.user.findMany({
    where: { emailVerifiedAt: null },
    select: { id: true, createdAt: true },
  });

  if (pending.length === 0) {
    console.log('No accounts left to grandfather.');
    return;
  }

  for (const user of pending) {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerifiedAt: user.createdAt },
    });
  }

  console.log(`Grandfathered ${pending.length} existing account(s).`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
