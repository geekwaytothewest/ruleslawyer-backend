import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { UserController } from './user.controller';
import {
  Context,
  MockContext,
  createMockContext,
} from '../../services/prisma/context';
import { UserModule } from '../../modules/user/user.module';

describe('UserController', () => {
  let controller: UserController;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      imports: [UserModule],
    }).compile();

    controller = module.get<UserController>(UserController);
    controller.ctx = ctx;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getUsedById', () => {
    it('should get a user by id', async () => {
      const user = {
        id: 1,
        email: 'test@geekway.com',
        name: 'Test User',
        superAdmin: false,
        username: 'TestUser',
        pronounsId: 1,
        pronouns: {
          id: 1,
          pronouns: 'She/Her',
        },
      };

      mockCtx.prisma.user.findUnique.mockResolvedValue(user);

      const u = await controller.getUserById('1');

      expect(u?.id).toBe(1);
    });

    it('should get a user by email', async () => {
      const user = {
        id: 1,
        email: 'test@geekway.com',
        name: 'Test User',
        superAdmin: false,
        username: 'TestUser',
        pronounsId: 1,
        pronouns: {
          id: 1,
          pronouns: 'She/Her',
        },
      };

      mockCtx.prisma.user.findUnique.mockResolvedValue(user);

      const u = await controller.getUserById('test@geekway.com');

      expect(u?.id).toBe(1);
    });

    it('should throw a not found error', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);

      expect(controller.getUserById('test@geekway.com')).rejects.toThrow();
    });
  });

  describe('getBadgesById', () => {
    const user = {
      id: 9,
      email: 'ada@geekway.com',
      name: 'Ada',
      username: null,
      superAdmin: false,
      pronounsId: null,
    };

    it("returns all of the user's attendee records, looked up by numeric id", async () => {
      const badges = [
        { id: 1, userId: 9, conventionId: 1 },
        { id: 2, userId: 9, conventionId: 2 },
      ] as any;
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
      mockCtx.prisma.attendee.findMany.mockResolvedValue(badges);

      const result = await controller.getBadgesById('9');

      expect(result).toBe(badges);
      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 9 } }),
      );
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 9 } }),
      );
    });

    it('looks the user up by email when the id is not numeric', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
      mockCtx.prisma.attendee.findMany.mockResolvedValue([]);

      await expect(
        controller.getBadgesById('ada@geekway.com'),
      ).resolves.toEqual([]);
      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'ada@geekway.com' } }),
      );
    });

    it('throws NotFound when the user does not exist', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);

      await expect(controller.getBadgesById('404')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockCtx.prisma.attendee.findMany).not.toHaveBeenCalled();
    });
  });

  describe('getPlays', () => {
    const user = {
      id: 9,
      email: 'ada@geekway.com',
      name: 'Ada',
      username: null,
      superAdmin: false,
      pronounsId: null,
    };

    it("returns the user's checkouts and plays, looked up by numeric id", async () => {
      const checkOuts = [
        {
          id: 1,
          attendeeId: 7,
          checkOut: new Date('2026-04-10T15:00:00Z'),
          checkIn: null,
          copyId: 3,
          submitted: false,
          copy: { id: 3, gameId: 4, game: { id: 4, name: 'Azul' } },
        },
      ] as any;
      const plays = [
        { id: 5, checkOutId: 1, attendeeId: 7, rating: 4, wantToWin: true },
      ] as any;
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
      mockCtx.prisma.checkOut.findMany.mockResolvedValue(checkOuts);
      mockCtx.prisma.player.findMany.mockResolvedValue(plays);

      const result = await controller.getPlays('9');

      expect(result).toEqual({ checkOuts, plays });
      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 9 } }),
      );
      expect(mockCtx.prisma.checkOut.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { attendee: { userId: 9 } } }),
      );
      expect(mockCtx.prisma.player.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { attendee: { userId: 9 } } }),
      );
    });

    it("looks the user up by email when the id is not numeric and queries by the user's id", async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);
      mockCtx.prisma.player.findMany.mockResolvedValue([]);

      await controller.getPlays('ada@geekway.com');

      expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { email: 'ada@geekway.com' } }),
      );
      expect(mockCtx.prisma.checkOut.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { attendee: { userId: 9 } } }),
      );
      expect(mockCtx.prisma.player.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { attendee: { userId: 9 } } }),
      );
    });

    it('returns empty lists when the user has no checkouts or plays', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);
      mockCtx.prisma.player.findMany.mockResolvedValue([]);

      await expect(controller.getPlays('9')).resolves.toEqual({
        checkOuts: [],
        plays: [],
      });
    });

    it('throws NotFound when the user does not exist', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);

      await expect(controller.getPlays('404')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockCtx.prisma.checkOut.findMany).not.toHaveBeenCalled();
      expect(mockCtx.prisma.player.findMany).not.toHaveBeenCalled();
    });
  });
});
