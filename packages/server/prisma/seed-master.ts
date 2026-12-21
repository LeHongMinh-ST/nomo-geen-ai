import { PrismaClient } from '@prisma/client';
import { seedMasterData } from './master-data.js';

const prisma = new PrismaClient();

async function main() {
  const summary = await seedMasterData(prisma);
  console.log(
    `Seed master data hoàn tất: ${summary.provinces} tỉnh/thành, ${summary.communes} xã/phường, ${summary.species} loài, ${summary.careTemplates} mẫu chăm sóc.`,
  );
}

await main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
