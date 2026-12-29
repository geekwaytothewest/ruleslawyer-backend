import { PrismaClient } from '@prisma/client';
import { startTestDatabase } from '../../../test/test-database';
import { Context } from '../prisma/context';
import { DrawService } from './draw.service';

// Certifying awards copies with raw SQL, so it is tested on a real database.
describe('DrawService.certify on a database', () => {
  const service = new DrawService();
  let database: Awaited<ReturnType<typeof startTestDatabase>>;
  let prisma: PrismaClient;
  let ctx: Context;

  beforeAll(async () => {
    database = await startTestDatabase();
    prisma = database.prisma;
    ctx = { prisma } as unknown as Context;
  }, 60_000);

  afterAll(() => database?.stop());

  /**
   * A collection of three copies whose draw gives copy 1 to Ada and copy 2 to
   * Bob. Copy 3 is left over, and Cy won nothing.
   */
  async function setUp(type: 'PLAY_AND_WIN' | 'DOOR_PRIZES') {
    await prisma.$executeRaw`TRUNCATE "User", "Organization" RESTART IDENTITY CASCADE`;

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
        playAndWinOpen: false,
      },
    });
    const { id: collectionId } = await prisma.collection.create({
      data: { name: 'Prizes', organizationId, allowWinning: true },
    });
    await prisma.conventionCollections.create({
      data: { conventionId, collectionId },
    });
    const { id: gameId } = await prisma.game.create({
      data: { name: 'Game', organizationId },
    });

    const copies: number[] = [];
    for (const barcode of ['1', '2', '3']) {
      const copy = await prisma.copy.create({
        data: {
          gameId,
          organizationId,
          collectionId,
          barcode,
          barcodeLabel: barcode,
          dateAdded: new Date('2026-01-01'),
        },
      });
      copies.push(copy.id);
    }

    const attendees: number[] = [];
    for (const name of ['Ada', 'Bob', 'Cy']) {
      const attendee = await prisma.attendee.create({
        data: {
          conventionId,
          badgeName: name,
          badgeFirstName: name,
          badgeLastName: 'Test',
          legalName: name,
          badgeNumber: name,
          barcode: name,
          checkedIn: true,
        },
      });
      attendees.push(attendee.id);
    }
    const [ada, bob, cy] = attendees;

    // One play that both winners took part in.
    const { id: checkOutId } = await prisma.checkOut.create({
      data: {
        attendeeId: ada,
        copyId: copies[0],
        checkOut: new Date('2026-01-01T10:00:00Z'),
        checkIn: new Date('2026-01-01T11:00:00Z'),
        players: {
          create: [ada, bob].map((attendeeId) => ({
            attendeeId,
            wantToWin: true,
          })),
        },
      },
    });

    const playId = type === 'PLAY_AND_WIN' ? checkOutId : null;
    const { id: drawId } = await prisma.draw.create({
      data: {
        conventionId,
        collectionId,
        drawnById: userId,
        type,
        wins: {
          create: [
            { copyId: copies[0], attendeeId: ada, checkOutId: playId },
            { copyId: copies[1], attendeeId: bob, checkOutId: playId },
          ],
        },
      },
    });

    return {
      scope: { conventionId, collectionId },
      userId,
      organizationId,
      typeId,
      drawId,
      checkOutId,
      copies,
      ada,
      bob,
      cy,
    };
  }

  type State = Awaited<ReturnType<typeof setUp>>;

  const winners = async () =>
    (await prisma.copy.findMany({ orderBy: { id: 'asc' } })).map(
      (copy) => copy.winnerId,
    );

  it.each(['PLAY_AND_WIN', 'DOOR_PRIZES'] as const)(
    'awards each copy of a %s draw to its winner',
    async (type) => {
      const state = await setUp(type);

      const draw = await service.certify(
        state.scope,
        state.drawId,
        state.userId,
        ctx,
      );

      expect(draw).toMatchObject({
        id: state.drawId,
        certifiedAt: expect.any(Date),
        certifiedById: state.userId,
      });
      expect(draw.wins).toHaveLength(2);
      expect(await winners()).toEqual([state.ada, state.bob, null]);
    },
  );

  it('awards the redraw, not the draw it replaced', async () => {
    const state = await setUp('DOOR_PRIZES');
    await prisma.draw.update({
      where: { id: state.drawId },
      data: { voidedAt: new Date(), voidReason: 'why' },
    });
    const redraw = await prisma.draw.create({
      data: {
        ...state.scope,
        drawnById: state.userId,
        type: 'DOOR_PRIZES',
        wins: { create: { copyId: state.copies[2], attendeeId: state.cy } },
      },
    });

    await service.certify(state.scope, redraw.id, state.userId, ctx);

    expect(await winners()).toEqual([null, null, state.cy]);
  });

  // Each change spoils Bob's win only. Ada's must not be awarded either.
  const updateCopy = (state: State, data: object) =>
    prisma.copy.update({ where: { id: state.copies[1] }, data });
  const updateBob = (state: State, data: object) =>
    prisma.attendee.update({ where: { id: state.bob }, data });

  it.each<
    [string, 'PLAY_AND_WIN' | 'DOOR_PRIZES', (state: State) => Promise<unknown>]
  >([
    [
      'the copy was retired',
      'PLAY_AND_WIN',
      (state) => updateCopy(state, { dateRetired: new Date() }),
    ],
    [
      'the copy is no longer winnable',
      'PLAY_AND_WIN',
      (state) => updateCopy(state, { winnable: false }),
    ],
    [
      'the copy already has a winner',
      'PLAY_AND_WIN',
      (state) => updateCopy(state, { winnerId: state.cy }),
    ],
    [
      'the copy moved to another collection',
      'PLAY_AND_WIN',
      async (state) => {
        const other = await prisma.collection.create({
          data: { name: 'Other', organizationId: state.organizationId },
        });
        await updateCopy(state, { collectionId: other.id });
      },
    ],
    [
      'the winner is no longer eligible for prizes',
      'PLAY_AND_WIN',
      (state) => updateBob(state, { eligibleForPrizes: false }),
    ],
    [
      'the winner moved to another convention',
      'PLAY_AND_WIN',
      async (state) => {
        const other = await prisma.convention.create({
          data: {
            name: 'Other',
            organizationId: state.organizationId,
            typeId: state.typeId,
            startDate: new Date('2027-01-01'),
            endDate: new Date('2027-01-04'),
          },
        });
        await updateBob(state, { conventionId: other.id });
      },
    ],
    [
      'the winner no longer wants to win',
      'PLAY_AND_WIN',
      (state) =>
        prisma.player.updateMany({
          where: { attendeeId: state.bob },
          data: { wantToWin: false },
        }),
    ],
    [
      'the winner was taken off the play',
      'PLAY_AND_WIN',
      (state) => prisma.player.deleteMany({ where: { attendeeId: state.bob } }),
    ],
    [
      'the door prize winner is no longer checked in',
      'DOOR_PRIZES',
      (state) => updateBob(state, { checkedIn: false }),
    ],
    [
      'the door prize badge is now a spare',
      'DOOR_PRIZES',
      (state) => updateBob(state, { badgeName: 'Attendee Blank 1' }),
    ],
  ])('awards nothing when %s', async (_, type, change) => {
    const state = await setUp(type);
    await change(state);
    const before = await winners();

    await expect(
      service.certify(state.scope, state.drawId, state.userId, ctx),
    ).rejects.toThrow('1 of 2 wins are no longer valid');

    expect(await winners()).toEqual(before);
    expect(
      await prisma.draw.findUniqueOrThrow({ where: { id: state.drawId } }),
    ).toMatchObject({ certifiedAt: null, certifiedById: null });
  });
});
