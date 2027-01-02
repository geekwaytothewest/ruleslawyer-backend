import { Test, TestingModule } from '@nestjs/testing';
import { UserService } from './user.service';
import { Context, MockContext, createMockContext } from '../prisma/context';

describe('UserService', () => {
  let service: UserService;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      providers: [UserService],
    }).compile();

    service = module.get<UserService>(UserService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('user', () => {
    it('should return a user', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue({
        id: 1,
        name: 'Test User',
        email: 'test@geekway.com',
        auth0Sub: null,
        username: 'testuser',
        superAdmin: false,
        pronounsId: 1,
      });

      const user = await service.user({ id: 1 }, ctx);

      expect(user?.id).toBe(1);
    });
  });

  describe('searchUsers', () => {
    it.each([[''], ['  '], ['ja'], [' ja '], [undefined as any]])(
      'returns nothing without querying for %p',
      async (search) => {
        await expect(service.searchUsers(search, ctx)).resolves.toEqual([]);
        expect(mockCtx.prisma.user.findMany).not.toHaveBeenCalled();
      },
    );

    it('matches every word against email or name, selecting only id, email and name', async () => {
      const users = [{ id: 1, email: 'jane@example.com', name: 'Jane Doe' }];
      mockCtx.prisma.user.findMany.mockResolvedValueOnce(users as any);

      await expect(service.searchUsers('  doe  jane ', ctx)).resolves.toBe(
        users,
      );

      const either = (w: string) => ({
        OR: [
          { email: { contains: w, mode: 'insensitive' } },
          { name: { contains: w, mode: 'insensitive' } },
        ],
      });
      expect(mockCtx.prisma.user.findMany).toHaveBeenCalledWith({
        where: { AND: [either('doe'), either('jane')] },
        select: { id: true, email: true, name: true, username: true },
        orderBy: [{ name: 'asc' }, { email: 'asc' }],
        take: 20,
      });
    });

    it('rejects when the query fails', async () => {
      mockCtx.prisma.user.findMany.mockRejectedValueOnce(new Error('boom'));

      await expect(service.searchUsers('jane', ctx)).rejects.toThrow('boom');
    });
  });

  describe('bindAuth0Sub', () => {
    it('binds the sub only while the account has none', async () => {
      mockCtx.prisma.user.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.bindAuth0Sub(1, 'auth0|abc', ctx)).resolves.toBe(
        true,
      );
      expect(mockCtx.prisma.user.updateMany).toHaveBeenCalledWith({
        where: { id: 1, auth0Sub: null },
        data: { auth0Sub: 'auth0|abc' },
      });
    });

    it('reports false when the account was already bound', async () => {
      mockCtx.prisma.user.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.bindAuth0Sub(1, 'auth0|abc', ctx)).resolves.toBe(
        false,
      );
    });
  });

  describe('createUser', () => {
    it('should create a user', async () => {
      mockCtx.prisma.user.create.mockResolvedValue({
        id: 1,
        name: 'Test User',
        email: 'test@geekway.com',
        auth0Sub: null,
        username: 'testuser',
        superAdmin: false,
        pronounsId: 1,
      });

      const user = await service.createUser(
        {
          name: 'Test User',
          email: 'test@geekway.com',
          username: 'testuser',
          superAdmin: false,
        },
        ctx,
      );

      expect(user?.id).toBe(1);
    });
  });

  describe('updateUser', () => {
    it('should update', async () => {
      mockCtx.prisma.user.update.mockResolvedValue({
        id: 1,
        email: 'test@geekway.com',
        auth0Sub: null,
        name: 'test user',
        superAdmin: false,
        username: 'testuser',
        pronounsId: 1,
      });

      const user = await service.updateUser(
        {
          where: {
            id: 1,
          },
          data: {
            superAdmin: false,
          },
        },
        ctx,
      );

      expect(user.superAdmin).toBe(false);
    });
  });

  describe('getUserCount', () => {
    it('should return a count', async () => {
      mockCtx.prisma.user.count.mockResolvedValue(1);

      expect(await service.getUserCount(ctx)).toBe(1);
    });
  });

  describe('convertToUserId', () => {
    it('should return the numeric id directly when given a number', async () => {
      const userId = await service.convertToUserId('5', ctx);

      expect(userId).toBe(5);
      expect(mockCtx.prisma.user.findUnique).not.toHaveBeenCalled();
    });

    it('should look up the user by email when given a non-numeric id', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue({ id: 42 } as any);

      const userId = await service.convertToUserId('test@geekway.com', ctx);

      expect(userId).toBe(42);
      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith({
        where: { email: 'test@geekway.com' },
      });
    });
  });

  describe('getCheckOutsAndPlays', () => {
    it("returns the user's checkouts (newest first, with copy and game) and plays (newest first, with game and players)", async () => {
      const checkOuts = [
        {
          id: 2,
          attendeeId: 7,
          checkOut: new Date('2026-04-11T15:00:00Z'),
          checkIn: null,
          copyId: 3,
          submitted: false,
          copy: { id: 3, gameId: 4, game: { id: 4, name: 'Azul' } },
        },
        {
          id: 1,
          attendeeId: 7,
          checkOut: new Date('2026-04-10T15:00:00Z'),
          checkIn: new Date('2026-04-10T17:00:00Z'),
          copyId: null,
          submitted: true,
          copy: null,
        },
      ] as any;
      const plays = [
        {
          id: 5,
          checkOutId: 1,
          attendeeId: 7,
          rating: 4,
          wantToWin: true,
          attendee: { convention: { id: 2, name: 'Geekway 2026' } },
          checkOut: {
            ...checkOuts[1],
            players: [
              {
                id: 5,
                checkOutId: 1,
                attendeeId: 7,
                rating: 4,
                wantToWin: true,
                attendee: { id: 7, badgeName: 'Ada' },
              },
              {
                id: 6,
                checkOutId: 1,
                attendeeId: 8,
                rating: null,
                wantToWin: false,
                attendee: { id: 8, badgeName: 'Grace' },
              },
            ],
          },
        },
      ] as any;
      mockCtx.prisma.checkOut.findMany.mockResolvedValue(checkOuts);
      mockCtx.prisma.player.findMany.mockResolvedValue(plays);

      const result = await service.getCheckOutsAndPlays(9, ctx);

      expect(result).toEqual({ checkOuts, plays });
      const convention = {
        select: { id: true, name: true, playAndWinOpen: true },
      };
      expect(mockCtx.prisma.checkOut.findMany).toHaveBeenCalledWith({
        where: { attendee: { userId: 9 } },
        orderBy: { checkOut: 'desc' },
        include: {
          copy: { include: { game: true, collection: true } },
          attendee: { select: { convention } },
        },
      });
      expect(mockCtx.prisma.player.findMany).toHaveBeenCalledWith({
        where: { attendee: { userId: 9 } },
        orderBy: { checkOut: { checkOut: 'desc' } },
        include: {
          attendee: { select: { convention } },
          checkOut: {
            include: {
              attendee: { select: { id: true, badgeName: true } },
              copy: { include: { game: true, collection: true } },
              players: {
                orderBy: { id: 'asc' },
                include: {
                  attendee: { select: { id: true, badgeName: true } },
                },
              },
            },
          },
        },
      });
    });

    it("selects only the borrower's and each other player's id and badge name", async () => {
      // The borrower and other players are other people's attendee records: legal name, email,
      // barcode and badge number must never come back to the requesting user.
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);
      mockCtx.prisma.player.findMany.mockResolvedValue([]);

      await service.getCheckOutsAndPlays(9, ctx);

      const args = mockCtx.prisma.player.findMany.mock.calls[0][0] as any;
      expect(args.include.checkOut.include.players.include.attendee).toEqual({
        select: { id: true, badgeName: true },
      });
      expect(args.include.checkOut.include.attendee).toEqual({
        select: { id: true, badgeName: true },
      });
    });

    it('returns empty lists when the user has no checkouts or plays', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);
      mockCtx.prisma.player.findMany.mockResolvedValue([]);

      await expect(service.getCheckOutsAndPlays(9, ctx)).resolves.toEqual({
        checkOuts: [],
        plays: [],
      });
    });

    it('rejects with the database error when the checkout query fails', async () => {
      const error = new Error('db down');
      mockCtx.prisma.checkOut.findMany.mockRejectedValue(error);

      await expect(service.getCheckOutsAndPlays(9, ctx)).rejects.toBe(error);
      expect(mockCtx.prisma.player.findMany).not.toHaveBeenCalled();
    });

    it('rejects with the database error when the play query fails', async () => {
      const error = new Error('db down');
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);
      mockCtx.prisma.player.findMany.mockRejectedValue(error);

      await expect(service.getCheckOutsAndPlays(9, ctx)).rejects.toBe(error);
    });
  });
});
