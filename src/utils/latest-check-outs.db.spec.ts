import { PrismaClient } from '@prisma/client';
import { startTestDatabase } from '../../test/test-database';
import { Context } from '../services/prisma/context';
import {
  withLatestCheckOuts,
  withLatestCopyCheckOuts,
} from './latest-check-outs';

// The query is raw SQL, so it is tested on a real database.
describe('latest checkouts on a database', () => {
  let database: Awaited<ReturnType<typeof startTestDatabase>>;
  let prisma: PrismaClient;
  let ctx: Context;
  let returned: number;
  let out: number;
  let unused: number;

  const at = (hour: number) => new Date(Date.UTC(2026, 4, 15, hour));

  beforeAll(async () => {
    database = await startTestDatabase();
    prisma = database.prisma;
    ctx = { prisma };

    const { id: ownerId } = await prisma.user.create({
      data: { email: 'o@test.dev' },
    });
    const { id: organizationId } = await prisma.organization.create({
      data: { name: 'Org', ownerId },
    });
    const { id: typeId } = await prisma.conventionType.create({
      data: { name: 'Type', organizationId },
    });
    const { id: conventionId } = await prisma.convention.create({
      data: {
        name: 'Con',
        organizationId,
        typeId,
        startDate: at(0),
        endDate: at(23),
      },
    });
    const { id: attendeeId } = await prisma.attendee.create({
      data: {
        conventionId,
        badgeName: 'Ada',
        badgeFirstName: 'Ada',
        badgeLastName: 'A',
        legalName: 'Ada A',
        badgeNumber: '1',
        barcode: '1',
      },
    });
    const { id: collectionId } = await prisma.collection.create({
      data: { name: 'Library', organizationId },
    });
    const { id: gameId } = await prisma.game.create({
      data: { name: 'Catan', organizationId },
    });
    const copy = async (
      label: string,
      checkOuts: { checkOut: Date; checkIn: Date | null }[],
    ) =>
      (
        await prisma.copy.create({
          data: {
            gameId,
            organizationId,
            collectionId,
            dateAdded: at(0),
            barcode: label,
            barcodeLabel: label,
            checkOuts: {
              create: checkOuts.map((c) => ({ ...c, attendeeId })),
            },
          },
        })
      ).id;

    // Saved out of order, so the newest isn't simply the last row.
    returned = await copy('1', [
      { checkOut: at(5), checkIn: at(6) },
      { checkOut: at(1), checkIn: at(2) },
      { checkOut: at(3), checkIn: at(4) },
    ]);
    out = await copy('2', [
      { checkOut: at(9), checkIn: null },
      { checkOut: at(1), checkIn: at(2) },
    ]);
    unused = await copy('3', []);
  }, 60_000);

  afterAll(() => database?.stop());

  it('matches what Prisma returns for take: 1', async () => {
    const expected = await prisma.copy.findMany({
      include: { checkOuts: { orderBy: { checkOut: 'desc' }, take: 1 } },
      orderBy: { id: 'asc' },
    });
    const copies = await prisma.copy.findMany({ orderBy: { id: 'asc' } });

    expect(await withLatestCheckOuts(copies, ctx)).toEqual(expected);
  });

  it('gives each copy only its newest checkout', async () => {
    const copies = await withLatestCheckOuts(
      [{ id: unused }, { id: out }, { id: returned }],
      ctx,
    );

    expect(copies).toEqual([
      { id: unused, checkOuts: [] },
      {
        id: out,
        checkOuts: [
          expect.objectContaining({ checkOut: at(9), checkIn: null }),
        ],
      },
      {
        id: returned,
        checkOuts: [
          expect.objectContaining({ checkOut: at(5), checkIn: at(6) }),
        ],
      },
    ]);
  });

  it('fills in the copies of several games, keeping their other fields', async () => {
    const games = await withLatestCopyCheckOuts(
      [
        { id: 1, name: 'A', copies: [{ id: out, label: 'x' }] },
        { id: 2, name: 'B', copies: [] },
        { id: 3, name: 'C', copies: [{ id: unused, label: 'y' }] },
      ],
      ctx,
    );

    expect(games).toEqual([
      {
        id: 1,
        name: 'A',
        copies: [
          {
            id: out,
            label: 'x',
            checkOuts: [expect.objectContaining({ checkOut: at(9) })],
          },
        ],
      },
      { id: 2, name: 'B', copies: [] },
      { id: 3, name: 'C', copies: [{ id: unused, label: 'y', checkOuts: [] }] },
    ]);
  });

  it('asks the database nothing when there are no copies', async () => {
    const queryRaw = jest.fn();
    const noQueries = { prisma: { $queryRaw: queryRaw } } as unknown as Context;

    expect(await withLatestCheckOuts([], noQueries)).toEqual([]);
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
