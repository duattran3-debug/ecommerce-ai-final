// Seeds the sample data ONLY when the users table is empty, so restarts never touch real data.
// (runSeed is idempotent anyway; this guard also keeps a restart fast and leaves user edits alone.)
const { PrismaClient } = require('@prisma/client');
const { runSeed } = require('../dist-seed/seed');

async function main() {
  const prisma = new PrismaClient();
  try {
    const users = await prisma.user.count();
    if (users === 0) {
      console.log('[seed] empty database -> loading sample data');
      await runSeed(prisma, (m) => console.log(`[seed] ${m}`));
    } else {
      console.log(`[seed] ${users} users already exist -> skipping`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error('[seed] failed:', e);
  process.exit(1);
});
