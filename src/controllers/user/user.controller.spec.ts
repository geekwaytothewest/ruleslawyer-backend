import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { UserController } from './user.controller';
import {
  Context,
  MockContext,
  createMockContext,
} from '../../services/prisma/context';
import { UserModule } from '../../modules/user/user.module';
import { CheckOutService } from '../../services/check-out/check-out.service';
import { SubmitPlayDto } from './dto/submit-play.dto';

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
        auth0Sub: null,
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
        auth0Sub: null,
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
      auth0Sub: null,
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
      auth0Sub: null,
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

  describe('getPrizes', () => {
    it("returns only certified wins on the user's badges", async () => {
      const prizes = [{ id: 1 }] as any;
      mockCtx.prisma.user.findUnique.mockResolvedValue({ id: 9 } as any);
      mockCtx.prisma.drawWin.findMany.mockResolvedValue(prizes);

      await expect(controller.getPrizes('9')).resolves.toBe(prizes);
      expect(mockCtx.prisma.drawWin.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            attendee: { userId: 9 },
            draw: { certifiedAt: { not: null }, voidedAt: null },
          },
        }),
      );
    });

    it('throws NotFound when the user does not exist', async () => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(null);

      await expect(controller.getPrizes('404')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockCtx.prisma.drawWin.findMany).not.toHaveBeenCalled();
    });
  });

  describe('play entry', () => {
    const user = {
      id: 9,
      email: 'ada@geekway.com',
      auth0Sub: null,
      name: 'Ada',
      username: null,
      superAdmin: false,
      pronounsId: null,
    };

    // A checked-in, unsubmitted checkout of a Play and Win copy, made on the
    // user's badge (attendee 7) at convention 2.
    const entry = (overrides: Record<string, unknown> = {}) =>
      ({
        id: 1,
        attendeeId: 7,
        checkOut: new Date('2026-04-10T15:00:00Z'),
        checkIn: new Date('2026-04-10T17:00:00Z'),
        copyId: 3,
        submitted: false,
        copy: {
          id: 3,
          gameId: 4,
          game: { id: 4, name: 'Azul', maxPlayers: 4 },
          collection: { id: 5, name: 'Play and Win', allowWinning: true },
        },
        attendee: {
          id: 7,
          badgeName: 'Ada',
          badgeNumber: '7',
          conventionId: 2,
          convention: { id: 2, name: 'Geekway 2026', playAndWinOpen: true },
        },
        players: [],
        ...overrides,
      }) as any;

    // The same checkout once its play was entered, with Ada at the table.
    const entered = (overrides: Record<string, unknown> = {}) =>
      entry({
        submitted: true,
        players: [
          {
            attendeeId: 7,
            rating: 4,
            wantToWin: true,
            attendee: { id: 7, badgeName: 'Ada', badgeNumber: '7' },
          },
        ],
        ...overrides,
      });

    beforeEach(() => {
      mockCtx.prisma.user.findUnique.mockResolvedValue(user);
    });

    describe('getPlayEntry', () => {
      it("returns the user's checkout, only when it is on one of their badges", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());

        await expect(
          controller.getPlayEntry('ada@geekway.com', 1),
        ).resolves.toEqual(entry());
        expect(mockCtx.prisma.user.findUnique).toHaveBeenCalledWith(
          expect.objectContaining({ where: { email: 'ada@geekway.com' } }),
        );
        expect(mockCtx.prisma.checkOut.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: 1, attendee: { userId: 9 } },
          }),
        );
      });

      it('only selects the badge fields the form shows', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());

        await controller.getPlayEntry('9', 1);

        const args = mockCtx.prisma.checkOut.findFirst.mock.calls[0][0] as any;
        expect(Object.keys(args.include.attendee.select).sort()).toEqual([
          'badgeName',
          'badgeNumber',
          'convention',
          'conventionId',
          'id',
        ]);
      });

      it("selects only the players' entry and badge fields, in entry order", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entered());

        await controller.getPlayEntry('9', 1);

        const args = mockCtx.prisma.checkOut.findFirst.mock.calls[0][0] as any;
        expect(args.include.players).toEqual({
          orderBy: { id: 'asc' },
          select: {
            attendeeId: true,
            rating: true,
            wantToWin: true,
            attendee: {
              select: { id: true, badgeName: true, badgeNumber: true },
            },
          },
        });
      });

      it('returns a checkout that cannot take a play, for the page to explain', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(
          entry({ submitted: true }),
        );

        await expect(controller.getPlayEntry('9', 1)).resolves.toMatchObject({
          submitted: true,
        });
      });

      it("throws NotFound for a missing checkout or someone else's", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(null);

        await expect(controller.getPlayEntry('9', 1)).rejects.toBeInstanceOf(
          NotFoundException,
        );
      });

      it('throws NotFound when the user does not exist', async () => {
        mockCtx.prisma.user.findUnique.mockResolvedValue(null);

        await expect(controller.getPlayEntry('404', 1)).rejects.toBeInstanceOf(
          NotFoundException,
        );
        expect(mockCtx.prisma.checkOut.findFirst).not.toHaveBeenCalled();
      });
    });

    describe('searchPlayers', () => {
      it("searches the checkout's convention", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());
        mockCtx.prisma.attendee.findMany.mockResolvedValue([
          { id: 8, badgeName: 'Grace Hopper', badgeNumber: '42' },
        ] as any);

        await expect(controller.searchPlayers('9', 1, 'gra')).resolves.toEqual({
          attendees: [{ id: 8, badgeName: 'Grace Hopper', badgeNumber: '42' }],
          tooBroad: false,
        });
        for (const [args] of mockCtx.prisma.attendee.findMany.mock.calls) {
          expect((args as any).where.conventionId).toBe(2);
        }
      });

      it.each([
        [
          'not a Play and Win game',
          { copy: { ...entry().copy, collection: { allowWinning: false } } },
        ],
        ['no copy linked', { copy: null }],
        [
          'Play and Win closed',
          {
            attendee: {
              ...entry().attendee,
              convention: {
                ...entry().attendee.convention,
                playAndWinOpen: false,
              },
            },
          },
        ],
        // Made outside Play and Win, so created submitted with no players.
        ['submitted with no play', { submitted: true }],
      ])(
        'refuses to search when the checkout cannot take a play (%s)',
        async (_label, overrides) => {
          mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry(overrides));

          await expect(
            controller.searchPlayers('9', 1, 'gra'),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(mockCtx.prisma.attendee.findMany).not.toHaveBeenCalled();
        },
      );

      it('searches while the game is still out, to fill out its play early', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(
          entry({ checkIn: null }),
        );
        mockCtx.prisma.attendee.findMany.mockResolvedValue([]);

        await expect(controller.searchPlayers('9', 1, 'gra')).resolves.toEqual({
          attendees: [],
          tooBroad: false,
        });
      });

      it('searches for a play already entered, to edit it', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entered());
        mockCtx.prisma.attendee.findMany.mockResolvedValue([]);

        await expect(controller.searchPlayers('9', 1, 'gra')).resolves.toEqual({
          attendees: [],
          tooBroad: false,
        });
      });

      it("throws NotFound for someone else's checkout", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(null);

        await expect(
          controller.searchPlayers('9', 1, 'gra'),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(mockCtx.prisma.attendee.findMany).not.toHaveBeenCalled();
      });
    });

    describe('previousPlayers', () => {
      it("lists the user's tablemates at the checkout's convention, without the checkout's badge", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());
        mockCtx.prisma.attendee.findMany.mockResolvedValue([
          {
            id: 8,
            badgeName: 'Grace Hopper',
            badgeNumber: '42',
            _count: { players: 2 },
          },
        ] as any);

        await expect(controller.previousPlayers('9', 1)).resolves.toEqual([
          { id: 8, badgeName: 'Grace Hopper', badgeNumber: '42' },
        ]);
        const args = mockCtx.prisma.attendee.findMany.mock.calls[0][0] as any;
        expect(args.where.conventionId).toBe(2);
        expect(args.where.id).toEqual({ not: entry().attendee.id });
        expect(args.where.players.some.checkOut.OR).toContainEqual({
          attendee: { userId: 9 },
        });
      });

      it.each([
        [
          'not a Play and Win game',
          { copy: { ...entry().copy, collection: { allowWinning: false } } },
        ],
        ['already submitted', { submitted: true }],
      ])(
        'refuses when the checkout cannot take a play (%s)',
        async (_label, overrides) => {
          mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry(overrides));

          await expect(
            controller.previousPlayers('9', 1),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(mockCtx.prisma.attendee.findMany).not.toHaveBeenCalled();
        },
      );

      it('lists them while the game is still out, to fill out its play early', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(
          entry({ checkIn: null }),
        );
        mockCtx.prisma.attendee.findMany.mockResolvedValue([]);

        await expect(controller.previousPlayers('9', 1)).resolves.toEqual([]);
      });

      it("throws NotFound for someone else's checkout", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(null);

        await expect(controller.previousPlayers('9', 1)).rejects.toBeInstanceOf(
          NotFoundException,
        );
        expect(mockCtx.prisma.attendee.findMany).not.toHaveBeenCalled();
      });
    });

    describe('submitPlay', () => {
      // Spied on the prototype: several modules each provide an instance.
      afterEach(() => jest.restoreAllMocks());

      const body: SubmitPlayDto = {
        players: [
          { attendeeId: 7, rating: 4, wantToWin: true },
          { attendeeId: 8, rating: null, wantToWin: false },
        ],
      };

      it("submits as the user, scoped to the checkout's convention", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());
        const submitted = { id: 1, submitted: true } as any;
        const submit = jest
          .spyOn(CheckOutService.prototype, 'submitPrizeEntry')
          .mockResolvedValue(submitted);

        await expect(controller.submitPlay('9', 1, body)).resolves.toBe(
          submitted,
        );
        expect(submit).toHaveBeenCalledWith(
          1,
          [
            { checkOutId: 1, attendeeId: 7, rating: 4, wantToWin: true },
            { checkOutId: 1, attendeeId: 8, rating: null, wantToWin: false },
          ],
          ctx,
          { conventionId: 2, attendeeUserId: 9 },
        );
      });

      it('stores an omitted rating as null', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());
        const submit = jest
          .spyOn(CheckOutService.prototype, 'submitPrizeEntry')
          .mockResolvedValue({} as any);

        await controller.submitPlay('9', 1, {
          players: [{ attendeeId: 7, wantToWin: true } as any],
        });

        expect(submit.mock.calls[0][1]).toEqual([
          { checkOutId: 1, attendeeId: 7, rating: null, wantToWin: true },
        ]);
      });

      it.each([
        [
          'not a Play and Win game',
          { copy: { ...entry().copy, collection: { allowWinning: false } } },
        ],
        [
          'Play and Win closed',
          {
            attendee: {
              ...entry().attendee,
              convention: {
                ...entry().attendee.convention,
                playAndWinOpen: false,
              },
            },
          },
        ],
        ['not checked in', { checkIn: null }],
        ['already submitted', entered()],
        ['submitted with no play', { submitted: true }],
      ])(
        'refuses when the checkout cannot take a play (%s)',
        async (_label, overrides) => {
          mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry(overrides));
          const submit = jest.spyOn(
            CheckOutService.prototype,
            'submitPrizeEntry',
          );

          await expect(
            controller.submitPlay('9', 1, body),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(submit).not.toHaveBeenCalled();
        },
      );

      it("throws NotFound for someone else's checkout", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(null);
        const submit = jest.spyOn(
          CheckOutService.prototype,
          'submitPrizeEntry',
        );

        await expect(
          controller.submitPlay('9', 1, body),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(submit).not.toHaveBeenCalled();
      });

      it('passes through the submission rules, e.g. players from another convention', async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entry());
        // submitPrizeEntry's own lookup of the checkout.
        mockCtx.prisma.checkOut.findUnique.mockResolvedValue({
          ...entry(),
          attendee: {
            id: 7,
            conventionId: 2,
            userId: 9,
            convention: { playAndWinOpen: true },
          },
        });
        mockCtx.prisma.attendee.count.mockResolvedValue(1);

        await expect(
          controller.submitPlay('9', 1, body),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(mockCtx.prisma.attendee.count).toHaveBeenCalledWith({
          where: { id: { in: [7, 8] }, conventionId: 2 },
        });
      });
    });

    describe('editPlay', () => {
      // Spied on the prototype: several modules each provide an instance.
      afterEach(() => jest.restoreAllMocks());

      const body: SubmitPlayDto = {
        players: [
          { attendeeId: 7, rating: 5, wantToWin: false },
          { attendeeId: 8, wantToWin: true } as any,
        ],
      };

      it("edits as the user, scoped to the checkout's convention", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(entered());
        const edited = { id: 1, submitted: true } as any;
        const edit = jest
          .spyOn(CheckOutService.prototype, 'editPrizeEntry')
          .mockResolvedValue(edited);

        await expect(controller.editPlay('9', 1, body)).resolves.toBe(edited);
        expect(edit).toHaveBeenCalledWith(
          1,
          [
            { checkOutId: 1, attendeeId: 7, rating: 5, wantToWin: false },
            { checkOutId: 1, attendeeId: 8, rating: null, wantToWin: true },
          ],
          ctx,
          { conventionId: 2, attendeeUserId: 9 },
        );
      });

      it.each([
        [
          'not a Play and Win game',
          {
            copy: { ...entry().copy, collection: { allowWinning: false } },
          },
        ],
        [
          'Play and Win closed',
          {
            attendee: {
              ...entry().attendee,
              convention: {
                ...entry().attendee.convention,
                playAndWinOpen: false,
              },
            },
          },
        ],
        ['not checked in', { checkIn: null }],
        ['not submitted yet', { submitted: false, players: [] }],
        ['submitted with no play', { players: [] }],
      ])(
        'refuses when there is no play to edit (%s)',
        async (_label, overrides) => {
          mockCtx.prisma.checkOut.findFirst.mockResolvedValue(
            entered(overrides),
          );
          const edit = jest.spyOn(CheckOutService.prototype, 'editPrizeEntry');

          await expect(
            controller.editPlay('9', 1, body),
          ).rejects.toBeInstanceOf(ConflictException);
          expect(edit).not.toHaveBeenCalled();
        },
      );

      it("throws NotFound for someone else's checkout", async () => {
        mockCtx.prisma.checkOut.findFirst.mockResolvedValue(null);
        const edit = jest.spyOn(CheckOutService.prototype, 'editPrizeEntry');

        await expect(controller.editPlay('9', 1, body)).rejects.toBeInstanceOf(
          NotFoundException,
        );
        expect(edit).not.toHaveBeenCalled();
      });
    });

    describe('SubmitPlayDto validation', () => {
      // Same options the submitPlay route applies.
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      const validate = (value: unknown) =>
        pipe.transform(value, { type: 'body', metatype: SubmitPlayDto });

      it('accepts players with an optional 1-5 rating', async () => {
        await expect(
          validate({
            players: [
              { attendeeId: 7, rating: 5, wantToWin: true },
              { attendeeId: 8, rating: null, wantToWin: false },
            ],
          }),
        ).resolves.toBeInstanceOf(SubmitPlayDto);
      });

      it.each([
        ['a rating above 5', { attendeeId: 7, rating: 6, wantToWin: true }],
        ['a rating below 1', { attendeeId: 7, rating: 0, wantToWin: true }],
        ['a missing attendee id', { rating: 3, wantToWin: true }],
        ['a missing wantToWin', { attendeeId: 7, rating: 3 }],
      ])('rejects %s', async (_label, player) => {
        await expect(validate({ players: [player] })).rejects.toThrow();
      });
    });
  });
});
