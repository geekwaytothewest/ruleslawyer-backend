import { Test, TestingModule } from '@nestjs/testing';
import { CheckOutService, PrizeEntryScope } from './check-out.service';
import { Context, MockContext, createMockContext } from '../prisma/context';
import { CheckOutModule } from '../../modules/check-out/check-out.module';
import { Prisma } from '@prisma/client';

describe('CheckOutService', () => {
  let service: CheckOutService;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      imports: [CheckOutModule],
    }).compile();

    service = module.get<CheckOutService>(CheckOutService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('checkout', () => {
    it('should checkout a game', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        winnerId: null,
        comments: null,
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            checkIn: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        organizationId: 1,
        collection: { id: 1, name: 'Play and Win', allowWinning: true },
      };

      const attendee = {
        id: 1,
        conventionId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        userId: null,
        badgeNumber: '1',
        badgeTypeId: 1,
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        email: 'test@geekway.com',
        pronounsId: 1,
        checkedIn: false,
        printed: false,
        registrationCode: 'fakecode',
        barcode: '*000001*',
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            checkIn: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      };

      mockCtx.prisma.attendee.findUnique.mockResolvedValue(attendee);

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      mockCtx.prisma.checkOut.create.mockResolvedValue({
        id: 1,
        checkOut: new Date(),
        copyId: 1,
        attendeeId: 1,
        checkIn: null,
        submitted: false,
      });

      await expect(
        service.checkOut(1, '*00001*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).resolves.toBeTruthy();

      // A Play and Win copy's checkout waits for its play to be submitted.
      expect(mockCtx.prisma.checkOut.create).toHaveBeenCalledWith({
        data: {
          copyId: 1,
          checkOut: expect.any(Date),
          attendeeId: 1,
          submitted: false,
        },
      });
    });

    it('marks a checkout of a copy outside Play and Win as already submitted', async () => {
      // Minimal shapes: an available copy in a collection that doesn't allow
      // winning, and an attendee with nothing checked out.
      mockCtx.prisma.copy.findUnique.mockResolvedValue({
        id: 2,
        checkOuts: [],
        collection: { id: 3, name: 'Library', allowWinning: false },
      } as any);
      mockCtx.prisma.attendee.findUnique.mockResolvedValue({
        id: 4,
        checkOuts: [],
      } as any);
      mockCtx.prisma.checkOut.create.mockResolvedValue({ id: 5 } as any);

      await expect(
        service.checkOut(3, '*00002*', 1, '*000004*', false, ctx, {
          userId: 1,
        }),
      ).resolves.toEqual({ id: 5 });

      // No play can be entered for it, so it never waits on one.
      expect(mockCtx.prisma.checkOut.create).toHaveBeenCalledWith({
        data: {
          copyId: 2,
          checkOut: expect.any(Date),
          attendeeId: 4,
          submitted: true,
        },
      });
    });

    it('looks the copy up with its collection', async () => {
      mockCtx.prisma.copy.findUnique.mockResolvedValue({
        id: 2,
        checkOuts: [],
        collection: { id: 3, name: 'Play and Win', allowWinning: true },
      } as any);
      mockCtx.prisma.attendee.findUnique.mockResolvedValue({
        id: 4,
        checkOuts: [],
      } as any);
      mockCtx.prisma.checkOut.create.mockResolvedValue({ id: 5 } as any);

      await service.checkOut(3, '*00002*', 1, '*000004*', false, ctx, {
        userId: 1,
      });

      expect(mockCtx.prisma.copy.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            collectionId_barcode: { collectionId: 3, barcode: '*00002*' },
          },
          include: expect.objectContaining({ collection: true }),
        }),
      );
    });

    it('should reject a bad copy', async () => {
      const attendee = {
        id: 1,
        conventionId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        userId: null,
        badgeNumber: '1',
        badgeTypeId: 1,
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        email: 'test@geekway.com',
        pronounsId: 1,
        checkedIn: false,
        printed: false,
        registrationCode: 'fakecode',
        barcode: '*000001*',
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      };

      mockCtx.prisma.attendee.findUnique.mockResolvedValue(attendee);

      mockCtx.prisma.copy.findUnique.mockResolvedValue(null);

      await expect(
        service.checkOut(1, '*000002*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).rejects.toThrow('copy not found');
    });

    it('should reject already checked out', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        winnerId: null,
        comments: null,
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        organizationId: 1,
      };

      const attendee = {
        id: 1,
        conventionId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        userId: null,
        badgeNumber: '1',
        badgeTypeId: 1,
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        email: 'test@geekway.com',
        pronounsId: 1,
        checkedIn: false,
        printed: false,
        registrationCode: 'fakecode',
        barcode: '*000001*',
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      };

      mockCtx.prisma.attendee.findUnique.mockResolvedValue(attendee);

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      await expect(
        service.checkOut(1, '*00002*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).rejects.toThrow('already checked out');
    });

    it('should reject bad attendee', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        comments: null,
        winnerId: null,
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        organizationId: 1,
      };

      mockCtx.prisma.attendee.findUnique.mockResolvedValue(null);

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      await expect(
        service.checkOut(1, '*00002*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).rejects.toThrow('already checked out');
    });

    it('should reject attendee with a checkout', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        winnerId: null,
        comments: null,
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            checkIn: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        organizationId: 1,
      };

      const attendee = {
        id: 1,
        conventionId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        userId: null,
        badgeNumber: '1',
        badgeTypeId: 1,
        tteBadgeId: 'xxx',
        tteBadgeNumber: 1,
        email: 'test@geekway.com',
        pronounsId: 1,
        checkedIn: false,
        printed: false,
        registrationCode: 'fakecode',
        barcode: '*000001*',
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      };

      mockCtx.prisma.attendee.findUnique.mockResolvedValue(attendee);

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      expect(
        service.checkOut(1, '*00002*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).rejects.toThrow(
        'attendee already has a game checked out. Game: undefined, Barcode: 1',
      );
    });

    it('should reject bad attendee', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        winnerId: null,
        comments: null,
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            checkIn: new Date(),
            copyId: 1,
            attendeeId: 1,
          },
        ],
        organizationId: 1,
      };

      mockCtx.prisma.attendee.findUnique.mockResolvedValue(null);

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      await expect(
        service.checkOut(1, '*00002*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).rejects.toThrow('attendee not found');
    });
  });

  describe('checkIn', () => {
    it('should checkin a game', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        comments: null,
        winnerId: null,
        checkOuts: [
          {
            id: 1,
            checkOut: new Date(),
            checkIn: null,
            copyId: 1,
            attendeeId: 1,
          },
        ],
        organizationId: 1,
      };

      const checkOut = {
        id: 1,
        checkOut: new Date(),
        checkIn: new Date(),
        copyId: 1,
        attendeeId: 1,
        submitted: false,
      };

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      mockCtx.prisma.checkOut.update.mockResolvedValue(checkOut);

      const checkIn = await service.checkIn(1, '*000001*', ctx);

      expect(checkIn.checkIn).toBeTruthy();
    });

    it('should copy not found', async () => {
      mockCtx.prisma.copy.findUnique.mockResolvedValue(null);

      await expect(service.checkIn(1, '*000001*', ctx)).rejects.toThrow(
        'copy not found',
      );
    });

    it('should already be checked in', async () => {
      const copy = {
        id: 1,
        gameId: 1,
        winnable: true,
        coverArtOverride: null,
        bggVersionOverride: null,
        dateAdded: new Date(),
        dateRetired: null,
        barcodeLabel: '1',
        barcode: '*000001*',
        collectionId: 1,
        winnerId: null,
        checkOuts: [],
        organizationId: 1,
        comments: null,
      };

      mockCtx.prisma.copy.findUnique.mockResolvedValue(copy);

      await expect(service.checkIn(1, '*000001*', ctx)).rejects.toThrow(
        'already checked in',
      );
    });
  });

  describe('getLongestCheckouts', () => {
    it('should get some checkouts', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([
        {
          id: 1,
          attendeeId: 1,
          checkOut: new Date(),
          checkIn: null,
          copyId: 1,
          submitted: false,
        },
      ]);

      const checkouts = await service.getLongestCheckouts(1, ctx);

      expect(checkouts.length).toBe(1);
    });

    it('only returns open checkouts from the given convention', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);

      await service.getLongestCheckouts(7, ctx);

      const args = mockCtx.prisma.checkOut.findMany.mock.calls[0][0] as any;
      expect(args.where).toEqual({
        checkIn: null,
        attendee: { conventionId: 7 },
      });
    });
  });

  describe('getRecentCheckouts', () => {
    it('should get some checkouts', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([
        {
          id: 1,
          attendeeId: 1,
          checkOut: new Date(),
          checkIn: null,
          copyId: 1,
          submitted: false,
        },
      ]);

      const checkouts = await service.getRecentCheckouts(1, ctx);

      expect(checkouts.length).toBe(1);
    });

    it('only returns open checkouts from the given convention', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);

      await service.getRecentCheckouts(7, ctx);

      const args = mockCtx.prisma.checkOut.findMany.mock.calls[0][0] as any;
      expect(args.where).toEqual({
        checkIn: null,
        attendee: { conventionId: 7 },
      });
    });
  });

  describe('submitPrizeEntry', () => {
    const staff: PrizeEntryScope = { conventionId: 1 };
    const attendee7: PrizeEntryScope = { conventionId: 1, attendeeUserId: 7 };

    const player = (attendeeId: number): Prisma.PlayerCreateManyInput => ({
      checkOutId: 1,
      attendeeId,
      wantToWin: true,
      rating: 5,
    });

    // A checked-in, unsubmitted checkout made on attendee 1's badge at
    // convention 1, which belongs to user 7.
    const mockCheckOut = (overrides: Record<string, unknown> = {}) =>
      mockCtx.prisma.checkOut.findUnique.mockResolvedValue({
        id: 1,
        attendeeId: 1,
        checkOut: new Date(),
        checkIn: new Date(),
        copyId: 1,
        submitted: false,
        attendee: {
          id: 1,
          conventionId: 1,
          userId: 7,
          convention: { playAndWinOpen: true },
        },
        copy: { game: { maxPlayers: 4 } },
        ...overrides,
      } as any);

    beforeEach(() => {
      mockCtx.prisma.$transaction.mockImplementation(((fn: any) =>
        fn(mockCtx.prisma)) as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 1 });
      mockCtx.prisma.player.createMany.mockResolvedValue({ count: 1 });
    });

    it('should fail if the checkout does not exist', async () => {
      mockCtx.prisma.checkOut.findUnique.mockResolvedValue(null);

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('checkout not found');
    });

    it('should fail if the checkout belongs to another convention', async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 2,
          userId: 7,
          convention: { playAndWinOpen: true },
        },
      });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('checkout not found');
    });

    it("should fail if an attendee submits someone else's checkout", async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 1,
          userId: 8,
          convention: { playAndWinOpen: true },
        },
      });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, attendee7),
      ).rejects.toThrow('not your checkout');
    });

    it('should fail if an attendee submits an unclaimed badge checkout', async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 1,
          userId: null,
          convention: { playAndWinOpen: true },
        },
      });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, attendee7),
      ).rejects.toThrow('not your checkout');
    });

    it('should fail if not checked in', async () => {
      mockCheckOut({ checkIn: null });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('not checked in');
    });

    it.each([
      ['staff', { conventionId: 1 }],
      ['an attendee', { conventionId: 1, attendeeUserId: 7 }],
    ])(
      'should fail for %s once Play and Win is closed',
      async (_label, scope: PrizeEntryScope) => {
        mockCheckOut({
          attendee: {
            id: 1,
            conventionId: 1,
            userId: 7,
            convention: { playAndWinOpen: false },
          },
        });

        await expect(
          service.submitPrizeEntry(1, [player(1)], ctx, scope),
        ).rejects.toThrow('play and win closed');
        expect(mockCtx.prisma.checkOut.updateMany).not.toHaveBeenCalled();
      },
    );

    it('should fail if already submitted', async () => {
      mockCheckOut({ submitted: true });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('already submitted');
    });

    it('should fail if no players', async () => {
      mockCheckOut();

      await expect(service.submitPrizeEntry(1, [], ctx, staff)).rejects.toThrow(
        'no players',
      );
    });

    it('should fail if bad rating', async () => {
      mockCheckOut();

      await expect(
        service.submitPrizeEntry(1, [{ ...player(1), rating: 69 }], ctx, staff),
      ).rejects.toThrow('invalid rating');
    });

    it('should fail if a player is listed twice', async () => {
      mockCheckOut();

      await expect(
        service.submitPrizeEntry(1, [player(1), player(1)], ctx, staff),
      ).rejects.toThrow('duplicate player');
      expect(mockCtx.prisma.player.createMany).not.toHaveBeenCalled();
    });

    it('should fail if a player is not an attendee of the convention', async () => {
      mockCheckOut();
      mockCtx.prisma.attendee.count.mockResolvedValue(1);

      await expect(
        service.submitPrizeEntry(1, [player(1), player(2)], ctx, staff),
      ).rejects.toThrow('player not in convention');

      const args = mockCtx.prisma.attendee.count.mock.calls[0][0] as any;
      expect(args.where.conventionId).toBe(1);
      expect(mockCtx.prisma.player.createMany).not.toHaveBeenCalled();
    });

    it('should fail if another submission claimed the checkout first', async () => {
      mockCheckOut();
      mockCtx.prisma.attendee.count.mockResolvedValue(1);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('already submitted');
      expect(mockCtx.prisma.player.createMany).not.toHaveBeenCalled();
    });

    it('should fail if bad players', async () => {
      mockCheckOut();
      mockCtx.prisma.attendee.count.mockResolvedValue(1);
      mockCtx.prisma.player.createMany.mockRejectedValue({ count: 0 });

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('failed creating players');
    });

    it('should submit a play for staff', async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 1,
          userId: null,
          convention: { playAndWinOpen: true },
        },
      });
      mockCtx.prisma.attendee.count.mockResolvedValue(2);

      await expect(
        service.submitPrizeEntry(1, [player(1), player(2)], ctx, staff),
      ).resolves.not.toBeUndefined();

      const claim = mockCtx.prisma.checkOut.updateMany.mock.calls[0][0] as any;
      expect(claim.where).toEqual({ id: 1, submitted: false });
      expect(mockCtx.prisma.player.createMany).toHaveBeenCalled();
    });

    it("should submit a play for an attendee's own checkout", async () => {
      mockCheckOut();
      mockCtx.prisma.attendee.count.mockResolvedValue(1);

      await expect(
        service.submitPrizeEntry(1, [player(1)], ctx, attendee7),
      ).resolves.not.toBeUndefined();
    });
  });

  describe('editPrizeEntry', () => {
    const staff: PrizeEntryScope = { conventionId: 1 };
    const attendee7: PrizeEntryScope = { conventionId: 1, attendeeUserId: 7 };

    const player = (attendeeId: number): Prisma.PlayerCreateManyInput => ({
      checkOutId: 1,
      attendeeId,
      wantToWin: true,
      rating: 5,
    });

    // A submitted checkout with two players, made on attendee 1's badge at
    // convention 1, which belongs to user 7.
    const mockCheckOut = (overrides: Record<string, unknown> = {}) =>
      mockCtx.prisma.checkOut.findUnique.mockResolvedValue({
        id: 1,
        attendeeId: 1,
        checkOut: new Date(),
        checkIn: new Date(),
        copyId: 1,
        submitted: true,
        attendee: {
          id: 1,
          conventionId: 1,
          userId: 7,
          convention: { playAndWinOpen: true },
        },
        copy: { game: { maxPlayers: 4 } },
        _count: { players: 2 },
        ...overrides,
      } as any);

    beforeEach(() => {
      mockCtx.prisma.$transaction.mockImplementation(((fn: any) =>
        fn(mockCtx.prisma)) as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 1 });
      mockCtx.prisma.player.deleteMany.mockResolvedValue({ count: 2 });
      mockCtx.prisma.player.createMany.mockResolvedValue({ count: 1 });
      mockCtx.prisma.attendee.count.mockResolvedValue(1);
    });

    it('replaces the players under a lock on the checkout', async () => {
      mockCheckOut();
      mockCtx.prisma.attendee.count.mockResolvedValue(2);

      await expect(
        service.editPrizeEntry(1, [player(3), player(4)], ctx, attendee7),
      ).resolves.not.toBeUndefined();

      const lock = mockCtx.prisma.checkOut.updateMany.mock.calls[0][0] as any;
      expect(lock).toEqual({
        where: { id: 1, submitted: true },
        data: { submitted: true },
      });
      expect(mockCtx.prisma.player.deleteMany).toHaveBeenCalledWith({
        where: { checkOutId: 1 },
      });
      expect(mockCtx.prisma.player.createMany).toHaveBeenCalledWith({
        data: [player(3), player(4)],
      });
      // Locked, then cleared, then refilled.
      const order = (m: jest.Mock) => m.mock.invocationCallOrder[0];
      expect(order(mockCtx.prisma.checkOut.updateMany as any)).toBeLessThan(
        order(mockCtx.prisma.player.deleteMany as any),
      );
      expect(order(mockCtx.prisma.player.deleteMany as any)).toBeLessThan(
        order(mockCtx.prisma.player.createMany as any),
      );
    });

    it('fails if the checkout belongs to another convention', async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 2,
          userId: 7,
          convention: { playAndWinOpen: true },
        },
      });

      await expect(
        service.editPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('checkout not found');
    });

    it("fails if an attendee edits someone else's checkout", async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 1,
          userId: 8,
          convention: { playAndWinOpen: true },
        },
      });

      await expect(
        service.editPrizeEntry(1, [player(1)], ctx, attendee7),
      ).rejects.toThrow('not your checkout');
    });

    it('fails once Play and Win is closed', async () => {
      mockCheckOut({
        attendee: {
          id: 1,
          conventionId: 1,
          userId: 7,
          convention: { playAndWinOpen: false },
        },
      });

      await expect(
        service.editPrizeEntry(1, [player(1)], ctx, attendee7),
      ).rejects.toThrow('play and win closed');
      expect(mockCtx.prisma.player.deleteMany).not.toHaveBeenCalled();
    });

    it.each([
      ['not submitted yet', { submitted: false, _count: { players: 0 } }],
      // Made outside Play and Win, so created submitted with no players.
      ['submitted with no players', { _count: { players: 0 } }],
    ])('fails if there is no play to edit (%s)', async (_label, overrides) => {
      mockCheckOut(overrides);

      await expect(
        service.editPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('no play to edit');
      expect(mockCtx.prisma.player.deleteMany).not.toHaveBeenCalled();
    });

    it.each([
      ['no players', [], 'no players'],
      ['too many players', [1, 2, 3, 4, 5, 6].map(player), 'too many players'],
      ['a bad rating', [{ ...player(1), rating: 69 }], 'invalid rating'],
      ['a player listed twice', [player(1), player(1)], 'duplicate player'],
    ])(
      'applies the submission rules: rejects %s',
      async (_label, players, message) => {
        mockCheckOut();

        await expect(
          service.editPrizeEntry(1, players, ctx, staff),
        ).rejects.toThrow(message);
        expect(mockCtx.prisma.player.deleteMany).not.toHaveBeenCalled();
      },
    );

    it('rejects players from another convention', async () => {
      mockCheckOut();
      mockCtx.prisma.attendee.count.mockResolvedValue(1);

      await expect(
        service.editPrizeEntry(1, [player(1), player(2)], ctx, staff),
      ).rejects.toThrow('player not in convention');
      expect(mockCtx.prisma.player.deleteMany).not.toHaveBeenCalled();
    });

    it('fails without touching players if the play is no longer submitted', async () => {
      mockCheckOut();
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.editPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('no play to edit');
      expect(mockCtx.prisma.player.deleteMany).not.toHaveBeenCalled();
      expect(mockCtx.prisma.player.createMany).not.toHaveBeenCalled();
    });

    it('fails if creating the new players fails', async () => {
      mockCheckOut();
      mockCtx.prisma.player.createMany.mockRejectedValue(new Error('db'));

      await expect(
        service.editPrizeEntry(1, [player(1)], ctx, staff),
      ).rejects.toThrow('failed creating players');
    });
  });

  describe('getCheckOuts', () => {
    it('should get all checkouts for a convention', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([{ id: 1 }] as any);

      const result = await service.getCheckOuts(1, ctx);

      expect(result.length).toBe(1);
    });

    it('only returns checkouts from the given convention', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);

      await service.getCheckOuts(7, ctx);

      const args = mockCtx.prisma.checkOut.findMany.mock.calls[0][0] as any;
      expect(args.where).toEqual({ attendee: { conventionId: 7 } });
    });
  });

  describe('getCheckOutsByCollectionId', () => {
    it('should get checkouts filtered by collection and convention', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([{ id: 1 }] as any);

      const result = await service.getCheckOutsByCollectionId(1, 2, ctx);

      expect(result.length).toBe(1);
      const args = mockCtx.prisma.checkOut.findMany.mock.calls[0][0] as any;
      expect(args.where.copy.collectionId).toBe(2);
      expect(args.where.attendee.conventionId).toBe(1);
    });
  });

  describe('submitPrizeEntry too many players', () => {
    it('should reject when there are more players than maxPlayers + 1', async () => {
      mockCtx.prisma.checkOut.findUnique.mockResolvedValue({
        id: 1,
        attendeeId: 1,
        checkOut: new Date(),
        checkIn: new Date(),
        copyId: 1,
        submitted: false,
        attendee: {
          id: 1,
          conventionId: 1,
          userId: 7,
          convention: { playAndWinOpen: true },
        },
        copy: { game: { maxPlayers: 2 } },
      } as any);

      const players: Prisma.PlayerCreateManyInput[] = [
        { checkOutId: 1, attendeeId: 1, wantToWin: false, rating: 5 },
        { checkOutId: 1, attendeeId: 2, wantToWin: false, rating: 5 },
        { checkOutId: 1, attendeeId: 3, wantToWin: false, rating: 5 },
        { checkOutId: 1, attendeeId: 4, wantToWin: false, rating: 5 },
      ];

      await expect(
        service.submitPrizeEntry(1, players, ctx, { conventionId: 1 }),
      ).rejects.toThrow('too many players');
    });
  });

  describe('getAttendeePrizeEntries', () => {
    it('should get attendee prize entries', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([
        {
          id: 1,
          attendeeId: 1,
          checkOut: new Date(),
          checkIn: new Date(),
          copyId: 1,
          submitted: false,
        },
      ]);

      await expect(
        service.getAttendeePrizeEntries('2410001', ctx, { conventionId: 1 }),
      ).resolves.toBeTruthy();

      const args = mockCtx.prisma.checkOut.findMany.mock.calls[0][0] as any;
      expect(args.where.AND[0].attendee).toEqual({
        badgeNumber: '2410001',
        conventionId: 1,
        convention: { playAndWinOpen: true },
      });
    });

    it('limits attendee-only callers to their own badge', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);

      await service.getAttendeePrizeEntries('2410001', ctx, {
        conventionId: 1,
        attendeeUserId: 7,
      });

      const args = mockCtx.prisma.checkOut.findMany.mock.calls[0][0] as any;
      expect(args.where.AND[0].attendee).toEqual({
        badgeNumber: '2410001',
        conventionId: 1,
        convention: { playAndWinOpen: true },
        userId: 7,
      });
    });
  });

  describe('error handling', () => {
    // The findMany-based readers return the prisma call without awaiting it, so
    // only a synchronous throw reaches their catch block.
    const boom = () => {
      throw new Error('db error');
    };

    it('getLongestCheckouts rejects when the query throws', async () => {
      mockCtx.prisma.checkOut.findMany.mockImplementation(boom as any);
      await expect(service.getLongestCheckouts(1, ctx)).rejects.toThrow(
        'db error',
      );
    });

    it('getRecentCheckouts rejects when the query throws', async () => {
      mockCtx.prisma.checkOut.findMany.mockImplementation(boom as any);
      await expect(service.getRecentCheckouts(1, ctx)).rejects.toThrow(
        'db error',
      );
    });

    it('getCheckOuts rejects when the query throws', async () => {
      mockCtx.prisma.checkOut.findMany.mockImplementation(boom as any);
      await expect(service.getCheckOuts(1, ctx)).rejects.toThrow('db error');
    });

    it('getCheckOutsByCollectionId rejects when the query throws', async () => {
      mockCtx.prisma.checkOut.findMany.mockImplementation(boom as any);
      await expect(
        service.getCheckOutsByCollectionId(1, 2, ctx),
      ).rejects.toThrow('db error');
    });

    it('getAttendeePrizeEntries rejects when the query throws', async () => {
      mockCtx.prisma.checkOut.findMany.mockImplementation(boom as any);
      await expect(
        service.getAttendeePrizeEntries('2410001', ctx, { conventionId: 1 }),
      ).rejects.toThrow('db error');
    });

    // These methods await their dependencies, so a rejected dependency lands in
    // the outer catch.
    it('checkOut rejects when the copy lookup fails', async () => {
      mockCtx.prisma.copy.findUnique.mockRejectedValue(new Error('db error'));
      await expect(
        service.checkOut(1, '*00001*', 1, '*000001*', false, ctx, {
          userId: 1,
        }),
      ).rejects.toThrow('db error');
    });

    it('checkIn rejects when the copy lookup fails', async () => {
      mockCtx.prisma.copy.findUnique.mockRejectedValue(new Error('db error'));
      await expect(service.checkIn(1, '*000001*', ctx)).rejects.toThrow(
        'db error',
      );
    });

    it('submitPrizeEntry rejects when the checkout lookup fails', async () => {
      mockCtx.prisma.checkOut.findUnique.mockRejectedValue(
        new Error('db error'),
      );
      await expect(
        service.submitPrizeEntry(1, [], ctx, { conventionId: 1 }),
      ).rejects.toThrow('db error');
    });
  });
});
