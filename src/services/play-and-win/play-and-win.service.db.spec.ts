import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { startTestDatabase } from '../../../test/test-database';
import { PlayAndWinModule } from '../../modules/play-and-win/play-and-win.module';
import { Context } from '../prisma/context';
import { PlayAndWinService } from './play-and-win.service';

// The Play and Win kiosk against a real Postgres, start to finish.
describe('PlayAndWinService queries', () => {
  let prisma: PrismaClient;
  let stop: (() => Promise<void>) | undefined;
  let ctx: Context;
  let service: PlayAndWinService;
  let conId: number;
  let otherConId: number;
  let ada: number;
  let grace: number;
  let stranger: number;
  let outsider: number;
  let copyId: number;
  let libraryCopyId: number;

  const checkOut = (
    attendeeId: number,
    over: {
      copyId?: number;
      hour?: number;
      checkIn?: Date | null;
      submitted?: boolean;
    } = {},
  ) => {
    const { hour = 1, ...rest } = over;
    return prisma.checkOut.create({
      data: {
        attendeeId,
        copyId,
        checkOut: new Date(Date.UTC(2026, 4, 1, hour)),
        checkIn: new Date(Date.UTC(2026, 4, 1, hour + 1)),
        submitted: false,
        ...rest,
      },
    });
  };
  const player = (attendeeId: number) => ({
    attendeeId,
    rating: null,
    wantToWin: true,
  });

  beforeAll(async () => {
    ({ prisma, stop } = await startTestDatabase());
    ctx = { prisma };
    const module = await Test.createTestingModule({
      imports: [PlayAndWinModule],
    }).compile();
    service = module.get(PlayAndWinService);

    const owner = await prisma.user.create({ data: { email: 'o@test.dev' } });
    const { id: organizationId } = await prisma.organization.create({
      data: { name: 'Org', ownerId: owner.id },
    });
    const { id: typeId } = await prisma.conventionType.create({
      data: { name: 'Type', organizationId },
    });
    const convention = async (name: string) =>
      (
        await prisma.convention.create({
          data: {
            name,
            organizationId,
            typeId,
            startDate: new Date(),
            endDate: new Date(),
          },
        })
      ).id;
    conId = await convention('Con');
    otherConId = await convention('Other');

    const copy = async (name: string, allowWinning: boolean) => {
      const { id: collectionId } = await prisma.collection.create({
        data: { name, organizationId, allowWinning },
      });
      const { id: gameId } = await prisma.game.create({
        data: { name, organizationId, maxPlayers: 2 },
      });
      return (
        await prisma.copy.create({
          data: {
            gameId,
            collectionId,
            organizationId,
            dateAdded: new Date(),
            barcode: name,
            barcodeLabel: name,
            winnable: allowWinning,
          },
        })
      ).id;
    };
    copyId = await copy('Azul', true);
    libraryCopyId = await copy('Chess', false);

    // None of them have an account.
    const attendee = async (
      conventionId: number,
      badgeNumber: string,
      badgeName: string,
      lostBadge = false,
    ) =>
      (
        await prisma.attendee.create({
          data: {
            conventionId,
            badgeNumber,
            badgeName,
            badgeFirstName: badgeName,
            badgeLastName: 'L',
            legalName: 'Private',
            barcode: badgeNumber,
            lostBadge,
          },
        })
      ).id;
    ada = await attendee(conId, '101', 'Ada');
    grace = await attendee(conId, '102', 'Grace');
    stranger = await attendee(conId, '103', 'Stranger');
    await attendee(conId, '104', 'Lost', true);
    outsider = await attendee(otherConId, '101', 'Outsider');
  }, 60_000);

  afterAll(() => stop?.());

  beforeEach(async () => {
    await prisma.player.deleteMany();
    await prisma.checkOut.deleteMany();
    await prisma.convention.updateMany({ data: { playAndWinOpen: true } });
  });

  it("lists only the badge's checked-in, unsubmitted Play and Win checkouts", async () => {
    const older = await checkOut(ada, { hour: 1 });
    const newer = await checkOut(ada, { hour: 5 });
    await checkOut(ada, { checkIn: null });
    await checkOut(ada, { submitted: true });
    await checkOut(ada, { copyId: libraryCopyId });
    await checkOut(grace);
    await checkOut(outsider);

    const result = await service.checkOuts(conId, '101', ctx);

    // Exact, so private details can't slip in.
    expect(result.attendee).toEqual({
      id: ada,
      badgeName: 'Ada',
      badgeNumber: '101',
    });
    expect(result.checkOuts.map((c) => c.id)).toEqual([newer.id, older.id]);
    expect(result.checkOuts[0].copy?.game.name).toBe('Azul');
  });

  it('refuses unknown and lost badges', async () => {
    for (const badge of ['999', '104']) {
      await expect(service.checkOuts(conId, badge, ctx)).rejects.toThrow(
        'attendee not found',
      );
    }
  });

  it('refuses everything while Play and Win is closed', async () => {
    const { id } = await checkOut(ada);
    await prisma.convention.update({
      where: { id: conId },
      data: { playAndWinOpen: false },
    });

    for (const attempt of [
      service.checkOuts(conId, '101', ctx),
      service.searchPlayers(conId, id, '102', ctx),
      service.previousPlayers(conId, id, ctx),
      service.submitPlay(conId, id, { players: [player(ada)] }, ctx),
    ]) {
      await expect(attempt).rejects.toThrow('play and win closed');
    }
  });

  it("can't reach another convention's checkouts", async () => {
    const { id } = await checkOut(outsider);

    for (const attempt of [
      service.playEntry(conId, id, ctx),
      service.searchPlayers(conId, id, '101', ctx),
      service.previousPlayers(conId, id, ctx),
      service.submitPlay(conId, id, { players: [player(ada)] }, ctx),
    ]) {
      await expect(attempt).rejects.toThrow('checkout not found');
    }
  });

  it('enters a play once, for a badge without an account', async () => {
    const { id } = await checkOut(ada);
    const play = { players: [player(ada), player(grace)] };

    await service.submitPlay(conId, id, play, ctx);

    const entered = await service.playEntry(conId, id, ctx);
    expect(entered.submitted).toBe(true);
    expect(entered.players.map((p) => p.attendeeId)).toEqual([ada, grace]);
    expect((await service.checkOuts(conId, '101', ctx)).checkOuts).toEqual([]);
    await expect(service.submitPlay(conId, id, play, ctx)).rejects.toThrow(
      'already submitted',
    );
  });

  it("refuses a game that isn't checked in", async () => {
    const { id } = await checkOut(ada, { checkIn: null });
    await expect(
      service.submitPlay(conId, id, { players: [player(ada)] }, ctx),
    ).rejects.toThrow('not checked in');
  });

  it("offers only the badge's own tablemates", async () => {
    const played = await checkOut(ada);
    await service.submitPlay(
      conId,
      played.id,
      { players: [player(ada), player(grace)] },
      ctx,
    );
    const others = await checkOut(stranger);
    await service.submitPlay(
      conId,
      others.id,
      { players: [player(stranger)] },
      ctx,
    );

    const { id } = await checkOut(ada);
    await expect(service.previousPlayers(conId, id, ctx)).resolves.toEqual([
      { id: grace, badgeName: 'Grace', badgeNumber: '102' },
    ]);
    await expect(
      service.searchPlayers(conId, id, 'stra', ctx),
    ).resolves.toMatchObject({ attendees: [{ id: stranger }] });
  });
});
