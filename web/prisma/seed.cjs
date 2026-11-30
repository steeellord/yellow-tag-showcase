/* eslint-disable @typescript-eslint/no-require-imports */
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
(async () => {
  try {
    const user = await prisma.user.upsert({
      where: { email: 'seed@local' },
      update: {},
      create: {
        id: require('crypto').randomUUID(),
        email: 'seed@local',
        name: 'Seed User',
        uniqueId: 'seed-1',
        trustScore: 100
      }
    });
    console.log('Seeded user:', user.id, user.email);
  } catch (e) {
    console.error('SEED ERROR', e);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
})();
