import { PrismaClient } from '@prisma/client';
import { startTestDatabase } from '../../../test/test-database';
import { Context } from '../prisma/context';
import { CollectionService } from './collection.service';

describe('CollectionService draws on a database', () => {
  const service = new CollectionService({} as any);
  let database: Awaited<ReturnType<typeof startTestDatabase>>;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await startTestDatabase();
    prisma = database.prisma;
  }, 60_000);

  afterAll(() => database?.stop());

  it('tells readers of certified draws, but never of provisional ones', async () => {
    const ctx = { prisma } as unknown as Context;
    const { id: userId } = await prisma.user.create({
      data: { email: 'admin@test.dev' },
    });
    const { id: organizationId } = await prisma.organization.create({
      data: { name: 'Org', ownerId: userId },
    });
    const { id: typeId } = await prisma.conventionType.create({
      data: { name: 'Type', organizationId },
    });
    const { id: conventionId } = await prisma.convention.create({
      data: {
        name: 'Con',
        organizationId,
        typeId,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-01-04'),
      },
    });
    const { id: collectionId } = await prisma.collection.create({
      data: { name: 'Prizes', organizationId, allowWinning: true },
    });
    const { id: drawId } = await prisma.draw.create({
      data: { conventionId, collectionId, drawnById: userId },
    });
    const read = async () => [
      await service.collection(collectionId, ctx),
      ...(await service.collectionsByOrg(organizationId, ctx)),
    ];

    for (const collection of await read()) {
      expect(collection.draws).toEqual([]);
      expect(collection._count).toEqual({ copies: 0, conventions: 0 });
    }

    const certifiedAt = new Date('2026-01-05');
    await prisma.draw.update({ where: { id: drawId }, data: { certifiedAt } });

    for (const collection of await read()) {
      expect(collection.draws).toEqual([{ certifiedAt }]);
    }
  });
});
