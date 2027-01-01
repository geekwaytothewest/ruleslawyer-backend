import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { AttendeeService } from './attendee.service';
import { MockContext, Context, createMockContext } from '../prisma/context';
import { AttendeeModule } from '../../modules/attendee/attendee.module';

describe('AttendeeService', () => {
  let service: AttendeeService;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    // Empty Pronouns table unless a test says otherwise.
    mockCtx.prisma.pronouns.findMany.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      imports: [AttendeeModule],
    }).compile();

    service = module.get<AttendeeService>(AttendeeService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('createAttendee', () => {
    it('should return an attendee', async () => {
      mockCtx.prisma.attendee.create.mockResolvedValue({
        id: 1,
        conventionId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        merch: null,
        userId: null,
        badgeNumber: '1',
        badgeTypeId: 1,
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        email: 'test@geekway.com',
        pronounsId: 1,
        checkedIn: false,
        printed: false,
        registrationCode: 'asdf',
        barcode: '*000001*',
        eligibleForPrizes: true,
        lostBadge: false,
      });

      const attendee = await service.createAttendee(
        {
          badgeName: 'asdf',
          badgeFirstName: 'asdf',
          badgeLastName: 'asdf',
          legalName: 'asdf',
          merch: null,
          badgeNumber: '1',
          barcode: '*000001*',
          convention: {
            connect: {
              id: 1,
            },
          },
        },
        ctx,
      );

      expect(attendee.id).toBe(1);
    });

    const createInput: Prisma.AttendeeCreateInput = {
      badgeName: 'asdf',
      badgeFirstName: 'asdf',
      badgeLastName: 'asdf',
      legalName: 'asdf',
      badgeNumber: '1',
      barcode: '*000001*',
      convention: { connect: { id: 1 } },
    };

    it('generates a registration code', async () => {
      await service.createAttendee(createInput, ctx);

      const { data } = mockCtx.prisma.attendee.create.mock.calls[0][0];
      expect(data.registrationCode).toMatch(/^[A-Z0-9]{12}$/);
    });

    it('generates a different registration code for each attendee', async () => {
      await service.createAttendee(createInput, ctx);
      await service.createAttendee(createInput, ctx);

      const [first, second] = mockCtx.prisma.attendee.create.mock.calls.map(
        ([args]) => args.data.registrationCode,
      );
      expect(first).not.toBe(second);
    });
  });

  describe('attendee', () => {
    it('should return an attendee', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue({
        id: 1,
        conventionId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        merch: null,
        userId: null,
        badgeNumber: '1',
        badgeTypeId: 1,
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        email: 'test@geekway.com',
        pronounsId: 1,
        checkedIn: false,
        printed: false,
        registrationCode: 'asdf',
        barcode: '*000001*',
        eligibleForPrizes: true,
        lostBadge: false,
      });

      expect(service.attendee({ id: 1 }, ctx)).resolves.toBeTruthy();
    });
  });

  describe('attendees', () => {
    it('should return attendees', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue([
        {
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
          registrationCode: 'asdf',
          barcode: '*000001*',
          merch: null,
          eligibleForPrizes: true,
          lostBadge: false,
        },
      ]);

      const attendees = await service.attendees(1, ctx);

      expect(attendees.length).toBe(1);
    });
  });

  describe('updateAttendee', () => {
    it('should update an attendee', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue({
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
        registrationCode: 'asdf',
        barcode: '*000001*',
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      });

      const attendee = await service.updateAttendee(
        {
          where: { id: 1 },
          data: { badgeName: 'asdf' },
        },
        ctx,
      );

      expect(attendee.badgeName).toBe('asdf');
    });
  });

  describe('syncAttendee', () => {
    it('should upsert an attendee', async () => {
      mockCtx.prisma.attendee.upsert.mockResolvedValue({ id: 1 } as any);

      const attendee = await service.syncAttendee(
        {
          badgeName: 'asdf',
          badgeFirstName: 'asdf',
          badgeLastName: 'asdf',
          legalName: 'asdf',
          badgeNumber: '1',
          barcode: '*000001*',
          tteBadgeNumber: 1,
          registrationCode: 'newcode',
          convention: { connect: { id: 1 } },
        },
        ctx,
      );

      expect(attendee?.id).toBe(1);
      expect(mockCtx.prisma.attendee.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            conventionId_tteBadgeNumber: {
              conventionId: 1,
              tteBadgeNumber: 1,
            },
          },
          create: expect.objectContaining({ registrationCode: 'newcode' }),
          update: expect.not.objectContaining({
            registrationCode: expect.anything(),
          }),
        }),
      );
    });
  });

  describe('syncAttendee with a Tabletop.Events id', () => {
    const data = {
      badgeName: 'Ada',
      badgeFirstName: 'Ada',
      badgeLastName: 'Lovelace',
      legalName: 'Ada Lovelace',
      badgeNumber: '2610012',
      barcode: '*2610012*',
      tteBadgeNumber: 12,
      tteBadgeId: 'badge-a',
      convention: { connect: { id: 1 } },
    };

    it('leaves a transferred or replaced badge alone', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue({ id: 5 } as any);

      await expect(service.syncAttendee(data, ctx)).resolves.toBeNull();

      expect(mockCtx.prisma.attendee.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            conventionId: 1,
            tteBadgeId: 'badge-a',
            tteBadgeNumber: null,
          },
        }),
      );
      expect(mockCtx.prisma.attendee.upsert).not.toHaveBeenCalled();
    });

    it('syncs any other badge', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(null);
      mockCtx.prisma.attendee.upsert.mockResolvedValue({ id: 5 } as any);

      await expect(service.syncAttendee(data, ctx)).resolves.toEqual({ id: 5 });
    });
  });

  describe('attendeeWithCheckouts', () => {
    it('should return an attendee with its checkouts', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue({
        id: 1,
        checkOuts: [],
      } as any);

      const attendee = await service.attendeeWithCheckouts({ id: 1 }, ctx);

      expect(attendee?.id).toBe(1);
      expect(mockCtx.prisma.attendee.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ include: { checkOuts: true } }),
      );
    });
  });

  describe('attendeesWithPronounsAndBadgeTypes', () => {
    it('should return attendees including pronouns and badge types', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue([{ id: 1 }] as any);

      const attendees = await service.attendeesWithPronounsAndBadgeTypes(
        1,
        ctx,
      );

      expect(attendees.length).toBe(1);
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { conventionId: 1 },
          include: { pronouns: true, badgeType: true },
        }),
      );
    });
  });

  describe('transferBadge', () => {
    it('should update the badge with the new attendee info', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue({
        id: 1,
        badgeFirstName: 'New',
        badgeLastName: 'Owner',
      } as any);

      const attendee = await service.transferBadge(
        1,
        {
          fromBadgeNumber: '1',
          newBadgeFirstName: 'New',
          newBadgeLastName: 'Owner',
          newBadgeName: 'New Owner',
          newBadgeLegalName: 'New Owner Legal',
          newBadgeEmail: 'new@geekway.com',
          newBadgePronouns: 'they/them',
          newBadgePronounsId: null,
        },
        ctx,
      );

      expect(attendee.badgeFirstName).toBe('New');
      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            conventionId_badgeNumber: {
              conventionId: 1,
              badgeNumber: '1',
            },
          },
        }),
      );

      // The badge is overwritten with the supplied new-attendee identity.
      const call = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(call.data.badgeFirstName).toBe('New');
      expect(call.data.badgeLastName).toBe('Owner');
      expect(call.data.legalName).toBe('New Owner Legal');
      expect(call.data.badgeName).toBe('New Owner');
      expect(call.data.email).toBe('new@geekway.com');

      // A free-text pronoun (no id) is upserted via connectOrCreate.
      expect(call.data.pronouns.connectOrCreate.create.pronouns).toBe(
        'they/them',
      );

      // The previous holder's account link is dropped.
      expect(call.data.user).toEqual({ disconnect: true });

      // Syncing stops, but the id stays so a full sync knows to skip it.
      expect(call.data.tteBadgeNumber).toBeNull();
      expect(call.data).not.toHaveProperty('tteBadgeId');
    });

    it('connects free-text pronouns to an existing row case-insensitively', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue({ id: 1 } as any);
      mockCtx.prisma.pronouns.findMany.mockResolvedValue([
        { id: 5, pronouns: 'They/Them' },
      ]);

      await service.transferBadge(
        1,
        {
          fromBadgeNumber: '1',
          newBadgeFirstName: 'New',
          newBadgeLastName: 'Owner',
          newBadgeName: 'New Owner',
          newBadgeLegalName: 'New Owner',
          newBadgeEmail: 'new@geekway.com',
          newBadgePronouns: 'they/them',
          newBadgePronounsId: null,
        },
        ctx,
      );

      const call = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(call.data.pronouns).toEqual({ connect: { id: 5 } });
    });

    it('connects to an existing pronoun when an id is supplied', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue({ id: 1 } as any);

      await service.transferBadge(
        1,
        {
          fromBadgeNumber: '1',
          newBadgeFirstName: 'New',
          newBadgeLastName: 'Owner',
          newBadgeName: 'New Owner',
          newBadgeLegalName: 'New Owner',
          newBadgeEmail: 'new@geekway.com',
          newBadgePronouns: 'they/them',
          newBadgePronounsId: 7,
        },
        ctx,
      );

      const call = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(call.data.pronouns).toEqual({ connect: { id: 7 } });
    });

    it('should default pronouns when none are provided', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue({ id: 1 } as any);

      await service.transferBadge(
        1,
        {
          fromBadgeNumber: '1',
          newBadgeFirstName: 'New',
          newBadgeLastName: 'Owner',
          newBadgeName: 'New Owner',
          newBadgeLegalName: 'New Owner',
          newBadgeEmail: '',
          newBadgePronouns: '',
          newBadgePronounsId: null,
        },
        ctx,
      );

      const call = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(call.data.pronouns.connectOrCreate.create.pronouns).toBe(
        'Prefer Not To Say',
      );
    });
  });

  describe('pronounsRelationInput', () => {
    it('looks pronouns up case-insensitively and connects to the match', async () => {
      mockCtx.prisma.pronouns.findMany.mockResolvedValue([
        { id: 2, pronouns: 'She/Her' },
      ]);

      const input = await service.pronounsRelationInput('she/her', ctx);

      expect(input).toEqual({ connect: { id: 2 } });
      expect(mockCtx.prisma.pronouns.findMany).toHaveBeenCalledWith({
        where: { pronouns: { equals: 'she/her', mode: 'insensitive' } },
        select: { id: true, pronouns: true },
      });
    });

    it('creates the pronouns when no row matches', async () => {
      const input = await service.pronounsRelationInput('xe/xem', ctx);

      expect(input).toEqual({
        connectOrCreate: {
          where: { pronouns: 'xe/xem' },
          create: { pronouns: 'xe/xem' },
        },
      });
    });
  });

  describe('replaceBadge', () => {
    it('stops both badges syncing, keeping their ids', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(oldBadge as any)
        .mockResolvedValueOnce(blankBadge as any);

      await service.replaceBadge(
        1,
        { fromBadgeNumber: '1', toBadgeNumber: '2' },
        ctx,
      );

      const updates = mockCtx.prisma.attendee.update.mock.calls;
      expect(updates).toHaveLength(2);
      for (const [{ data }] of updates) {
        expect(data.tteBadgeNumber).toBeNull();
        expect(data).not.toHaveProperty('tteBadgeId');
      }
    });

    const oldBadge = {
      id: 1,
      badgeFirstName: 'Real',
      badgeLastName: 'Attendee',
      legalName: 'Real Attendee',
      badgeName: 'Real Attendee',
      pronounsId: 5,
      userId: 42,
      email: 'real@geekway.com',
    };

    const blankBadge = {
      id: 2,
      badgeName: 'Attendee Blank 2',
    };

    const runTransaction = () => {
      mockCtx.prisma.$transaction.mockImplementation((cb: any) =>
        cb(mockCtx.prisma),
      );
    };

    it('should move the attendee onto the blank badge', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(oldBadge as any)
        .mockResolvedValueOnce(blankBadge as any);
      mockCtx.prisma.attendee.update.mockResolvedValue({} as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 } as any);

      await service.replaceBadge(
        1,
        { fromBadgeNumber: '1', toBadgeNumber: '2' },
        ctx,
      );

      // old badge flagged as lost, new badge updated, checkouts moved
      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledTimes(2);
      expect(mockCtx.prisma.checkOut.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { attendeeId: oldBadge.id },
          data: { attendeeId: blankBadge.id },
        }),
      );
    });

    it('marks the old badge lost and copies the identity onto the blank badge', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(oldBadge as any)
        .mockResolvedValueOnce(blankBadge as any);
      mockCtx.prisma.attendee.update.mockResolvedValue({} as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 } as any);
      mockCtx.prisma.copy.updateMany.mockResolvedValue({ count: 0 } as any);
      mockCtx.prisma.player.updateMany.mockResolvedValue({ count: 0 } as any);

      await service.replaceBadge(
        1,
        { fromBadgeNumber: '1', toBadgeNumber: '2' },
        ctx,
      );

      // First update retires the old badge and strips its identity.
      const oldUpdate = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(oldUpdate.where.conventionId_badgeNumber.badgeNumber).toBe('1');
      expect(oldUpdate.data).toEqual(
        expect.objectContaining({
          lostBadge: true,
          eligibleForPrizes: false,
          badgeName: 'Real Attendee (Lost Badge)',
          badgeLastName: 'Attendee (Lost Badge)',
          userId: null,
          email: null,
        }),
      );

      // Second update moves the real identity onto the blank badge.
      const newUpdate = mockCtx.prisma.attendee.update.mock.calls[1][0] as any;
      expect(newUpdate.where.conventionId_badgeNumber.badgeNumber).toBe('2');
      expect(newUpdate.data).toEqual(
        expect.objectContaining({
          badgeFirstName: 'Real',
          badgeLastName: 'Attendee',
          legalName: 'Real Attendee',
          badgeName: 'Real Attendee',
          email: 'real@geekway.com',
          user: { connect: { id: 42 } },
          pronouns: { connect: { id: 5 } },
        }),
      );

      // Won copies and game-session players follow the person to the new badge.
      expect(mockCtx.prisma.copy.updateMany).toHaveBeenCalledWith({
        where: { winnerId: oldBadge.id },
        data: { winnerId: blankBadge.id },
      });
      expect(mockCtx.prisma.player.updateMany).toHaveBeenCalledWith({
        where: { attendeeId: oldBadge.id },
        data: { attendeeId: blankBadge.id },
      });
      // So do wins in draws that aren't certified yet.
      expect(mockCtx.prisma.drawWin.updateMany).toHaveBeenCalledWith({
        where: { attendeeId: oldBadge.id },
        data: { attendeeId: blankBadge.id },
      });
    });

    it.each([true, false])(
      'moves eligibleForPrizes=%s and checkedIn onto the new badge',
      async (eligibleForPrizes) => {
        runTransaction();
        mockCtx.prisma.attendee.findUnique
          .mockResolvedValueOnce({
            ...oldBadge,
            eligibleForPrizes,
            checkedIn: true,
          } as any)
          .mockResolvedValueOnce({
            ...blankBadge,
            eligibleForPrizes: !eligibleForPrizes,
          } as any);

        await service.replaceBadge(
          1,
          { fromBadgeNumber: '1', toBadgeNumber: '2' },
          ctx,
        );

        const [oldUpdate, newUpdate] =
          mockCtx.prisma.attendee.update.mock.calls.map(([args]) => args.data);
        expect(oldUpdate.eligibleForPrizes).toBe(false);
        expect(newUpdate.eligibleForPrizes).toBe(eligibleForPrizes);
        expect(newUpdate.checkedIn).toBe(true);
      },
    );

    it('disconnects the user on the new badge when the old badge had no account', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce({ ...oldBadge, userId: null } as any)
        .mockResolvedValueOnce(blankBadge as any);
      mockCtx.prisma.attendee.update.mockResolvedValue({} as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 } as any);
      mockCtx.prisma.copy.updateMany.mockResolvedValue({ count: 0 } as any);
      mockCtx.prisma.player.updateMany.mockResolvedValue({ count: 0 } as any);

      await service.replaceBadge(
        1,
        { fromBadgeNumber: '1', toBadgeNumber: '2' },
        ctx,
      );

      const newUpdate = mockCtx.prisma.attendee.update.mock.calls[1][0] as any;
      expect(newUpdate.data.user).toEqual({ disconnect: true });
    });

    it('disconnects pronouns on the new badge when the old badge had none', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce({ ...oldBadge, pronounsId: null } as any)
        .mockResolvedValueOnce(blankBadge as any);
      mockCtx.prisma.attendee.update.mockResolvedValue({} as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 } as any);
      mockCtx.prisma.copy.updateMany.mockResolvedValue({ count: 0 } as any);
      mockCtx.prisma.player.updateMany.mockResolvedValue({ count: 0 } as any);

      await service.replaceBadge(
        1,
        { fromBadgeNumber: '1', toBadgeNumber: '2' },
        ctx,
      );

      // Must not coerce a null pronounsId into connect: { id: 0 }.
      const newUpdate = mockCtx.prisma.attendee.update.mock.calls[1][0] as any;
      expect(newUpdate.data.pronouns).toEqual({ disconnect: true });
    });

    it('accepts a replacement badge whatever its name', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(oldBadge as any)
        .mockResolvedValueOnce({ id: 2, badgeName: 'Spare 2' } as any);
      mockCtx.prisma.attendee.update.mockResolvedValue({} as any);
      mockCtx.prisma.checkOut.updateMany.mockResolvedValue({ count: 0 } as any);

      await service.replaceBadge(
        1,
        { fromBadgeNumber: '1', toBadgeNumber: '2' },
        ctx,
      );

      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['is checked in', { id: 2, checkedIn: true }, 'already checked in'],
      ['is lost', { id: 2, lostBadge: true }, "lost badge can't be used"],
      ['is the badge being replaced', oldBadge, "lost badge can't be used"],
    ])('refuses when the new badge %s', async (_, newBadge, message) => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(oldBadge as any)
        .mockResolvedValueOnce(newBadge as any);

      await expect(
        service.replaceBadge(
          1,
          { fromBadgeNumber: '1', toBadgeNumber: '2' },
          ctx,
        ),
      ).rejects.toThrow(message);
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('should reject when the old badge is not found', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(blankBadge as any);

      await expect(
        service.replaceBadge(
          1,
          { fromBadgeNumber: '1', toBadgeNumber: '2' },
          ctx,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('should reject when the new badge is not found', async () => {
      runTransaction();
      mockCtx.prisma.attendee.findUnique
        .mockResolvedValueOnce(oldBadge as any)
        .mockResolvedValueOnce(null);

      await expect(
        service.replaceBadge(
          1,
          { fromBadgeNumber: '1', toBadgeNumber: '2' },
          ctx,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // Each method wraps a synchronous prisma call in try/catch and rejects on
  // failure. The catch is only reached by a synchronous throw, since the prisma
  // call is returned without being awaited.
  describe('error handling', () => {
    const boom = () => {
      throw new Error('db error');
    };

    it('createAttendee rejects when the create throws', async () => {
      mockCtx.prisma.attendee.create.mockImplementation(boom as any);
      await expect(
        service.createAttendee(
          { convention: { connect: { id: 1 } } } as any,
          ctx,
        ),
      ).rejects.toThrow('db error');
    });

    it('syncAttendee rejects when the upsert throws', async () => {
      mockCtx.prisma.attendee.upsert.mockImplementation(boom as any);
      await expect(
        service.syncAttendee(
          { convention: { connect: { id: 1 } }, tteBadgeNumber: 1 } as any,
          ctx,
        ),
      ).rejects.toThrow('db error');
    });

    it('attendee rejects when the query throws', async () => {
      mockCtx.prisma.attendee.findUnique.mockImplementation(boom as any);
      await expect(service.attendee({ id: 1 }, ctx)).rejects.toThrow(
        'db error',
      );
    });

    it('attendeeWithCheckouts rejects when the query throws', async () => {
      mockCtx.prisma.attendee.findUnique.mockImplementation(boom as any);
      await expect(
        service.attendeeWithCheckouts({ id: 1 }, ctx),
      ).rejects.toThrow('db error');
    });

    it('attendees rejects when the query throws', async () => {
      mockCtx.prisma.attendee.findMany.mockImplementation(boom as any);
      await expect(service.attendees(1, ctx)).rejects.toThrow('db error');
    });

    it('attendeesWithPronounsAndBadgeTypes rejects when the query throws', async () => {
      mockCtx.prisma.attendee.findMany.mockImplementation(boom as any);
      await expect(
        service.attendeesWithPronounsAndBadgeTypes(1, ctx),
      ).rejects.toThrow('db error');
    });

    it('updateAttendee rejects when the update throws', async () => {
      mockCtx.prisma.attendee.update.mockImplementation(boom as any);
      await expect(
        service.updateAttendee({ where: { id: 1 }, data: {} }, ctx),
      ).rejects.toThrow('db error');
    });

    it('transferBadge rejects when the update throws', async () => {
      mockCtx.prisma.attendee.update.mockImplementation(boom as any);
      await expect(
        service.transferBadge(
          1,
          {
            fromBadgeNumber: '1',
            newBadgeFirstName: 'New',
            newBadgeLastName: 'Owner',
            newBadgeName: 'New Owner',
            newBadgeLegalName: 'New Owner',
            newBadgeEmail: 'new@geekway.com',
            newBadgePronouns: 'they/them',
            newBadgePronounsId: null,
          },
          ctx,
        ),
      ).rejects.toThrow('db error');
    });

    it('replaceBadge rejects when the transaction throws', async () => {
      mockCtx.prisma.$transaction.mockImplementation(boom as any);
      await expect(
        service.replaceBadge(
          1,
          { fromBadgeNumber: '1', toBadgeNumber: '2' },
          ctx,
        ),
      ).rejects.toThrow('db error');
    });
  });
  describe('attendeeQrCodeLookup', () => {
    it('finds the attendee matching QR code, badge name, and badge number', async () => {
      const attendee = {
        id: 7,
        registrationCode: 'ABC123',
        badgeName: 'Ada Lovelace ',
      } as any;
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(attendee);

      const result = await service.attendeeQrCodeLookup(
        'ABC123',
        'ada lovelace',
        '42',
        ctx,
      );

      expect(result).toBe(attendee);
      expect(mockCtx.prisma.attendee.findFirst).toHaveBeenCalledWith({
        where: {
          registrationCode: 'ABC123',
          badgeNumber: '42',
          lostBadge: false,
        },
      });
    });

    it('returns null when the code and number match but the name does not', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue({
        id: 7,
        badgeName: 'Ada Lovelace',
      } as any);

      await expect(
        service.attendeeQrCodeLookup('ABC123', 'Grace Hopper', '42', ctx),
      ).resolves.toBeNull();
    });

    it('returns null (rather than throwing) when nothing matches', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(null);

      await expect(
        service.attendeeQrCodeLookup('NOPE', 'Nobody', '0', ctx),
      ).resolves.toBeNull();
    });
  });

  describe('getByUserId', () => {
    it("returns the user's badges with convention name and pronouns, newest convention first", async () => {
      const badges = [
        { id: 2, userId: 9, convention: { id: 2, name: 'Geekway 2026' } },
        { id: 1, userId: 9, convention: { id: 1, name: 'Geekway 2025' } },
      ] as any;
      mockCtx.prisma.attendee.findMany.mockResolvedValue(badges);

      const result = await service.getByUserId(9, ctx);

      expect(result).toBe(badges);
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledWith({
        where: { userId: 9 },
        // Only the convention's id and name: never its logo blobs.
        include: {
          convention: { select: { id: true, name: true } },
          pronouns: true,
        },
        orderBy: { convention: { startDate: 'desc' } },
      });
    });
  });

  describe('getByUserIdAndConvention', () => {
    it('scopes the lookup to both the user and the convention', async () => {
      const attendee = { id: 3, userId: 9, conventionId: 2 } as any;
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(attendee);

      const result = await service.getByUserIdAndConvention(9, 2, ctx);

      expect(result).toBe(attendee);
      expect(mockCtx.prisma.attendee.findFirst).toHaveBeenCalledWith({
        where: { userId: 9, conventionId: 2 },
      });
    });

    it('returns null when the user has no attendee at that convention', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(null);

      await expect(
        service.getByUserIdAndConvention(9, 2, ctx),
      ).resolves.toBeNull();
    });
  });

  // Attendee rows hold legal names, emails and the registration code that
  // claims a badge; none of it may reach the logs, on success or failure.
  describe('logging', () => {
    const secrets = ['Lovelace', 'ada@example.com', 'REGCODE123', 'Ada Badge'];
    let logged: string[];

    beforeEach(() => {
      logged = [];
      const capture = (message: string) => {
        logged.push(String(message));
      };
      jest.spyOn(service['logger'], 'log').mockImplementation(capture);
      jest.spyOn(service['logger'], 'error').mockImplementation(capture);
    });

    const expectNoSecrets = () => {
      expect(logged.length).toBeGreaterThan(0);
      for (const line of logged) {
        for (const secret of secrets) {
          expect(line).not.toContain(secret);
        }
      }
    };

    const attendeeInput = {
      badgeNumber: '101',
      badgeName: 'Ada Badge',
      badgeFirstName: 'Ada',
      badgeLastName: 'Lovelace',
      legalName: 'Ada Lovelace Legal',
      email: 'ada@example.com',
      registrationCode: 'REGCODE123',
      tteBadgeNumber: 101,
      convention: { connect: { id: 2 } },
    } as any;

    it('logs only ids when creating and syncing', async () => {
      mockCtx.prisma.attendee.create.mockResolvedValue({ id: 1 } as any);
      mockCtx.prisma.attendee.upsert.mockResolvedValue({ id: 1 } as any);

      await service.createAttendee(attendeeInput, ctx);
      await service.syncAttendee(attendeeInput, ctx);

      expectNoSecrets();
      expect(logged[0]).toContain('conventionId=2, badgeNumber=101');
    });

    it('logs only ids when the create fails validation', async () => {
      // Prisma validation errors print the query arguments in their message.
      mockCtx.prisma.attendee.create.mockRejectedValue(
        new Prisma.PrismaClientValidationError(
          `Invalid invocation: { legalName: "Ada Lovelace Legal", email: "ada@example.com", registrationCode: "REGCODE123" }`,
          { clientVersion: 'test' },
        ),
      );

      await expect(
        service.createAttendee(attendeeInput, ctx),
      ).rejects.toBeDefined();

      expectNoSecrets();
      expect(logged[logged.length - 1]).toContain(
        'PrismaClientValidationError',
      );
    });

    it('logs field names, not values, when updating', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue({ id: 1 } as any);

      await service.updateAttendee(
        {
          where: { id: 1 },
          data: {
            legalName: 'Ada Lovelace Legal',
            email: 'ada@example.com',
          },
        },
        ctx,
      );

      expectNoSecrets();
      expect(logged[0]).toContain('id=1, fields=legalName,email');
    });

    it('logs only the badge number when transferring a badge', async () => {
      mockCtx.prisma.attendee.update.mockRejectedValue(new Error('db error'));

      await expect(
        service.transferBadge(
          2,
          {
            fromBadgeNumber: '101',
            newBadgeFirstName: 'Ada',
            newBadgeLastName: 'Lovelace',
            newBadgeEmail: 'ada@example.com',
            newBadgeName: 'Ada Badge',
            newBadgeLegalName: 'Ada Lovelace Legal',
            newBadgePronounsId: null,
          },
          ctx,
        ),
      ).rejects.toThrow('db error');

      expectNoSecrets();
    });
  });

  describe('searchPlayers', () => {
    const person = (id: number, badgeName: string) => ({
      id,
      badgeName,
      badgeNumber: String(100 + id),
    });

    it('returns nothing for an empty search without querying', async () => {
      await expect(service.searchPlayers(1, '   ', ctx)).resolves.toEqual({
        attendees: [],
        tooBroad: false,
      });
      expect(mockCtx.prisma.attendee.findMany).not.toHaveBeenCalled();
    });

    it('finds an exact badge number first, selecting only id, badge name and number', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValueOnce([
        person(7, 'Ada Lovelace'),
      ] as any);

      await expect(service.searchPlayers(1, ' 42 ', ctx)).resolves.toEqual({
        attendees: [person(7, 'Ada Lovelace')],
        tooBroad: false,
      });
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledTimes(1);
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { conventionId: 1, badgeNumber: '42' },
          select: { id: true, badgeName: true, badgeNumber: true },
        }),
      );
    });

    it('matches names whose words start with every search word', async () => {
      mockCtx.prisma.attendee.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          person(1, 'Ada Lovelace'),
          // Contains "ada" and "lov", but no word starts with "lov".
          person(2, 'Adam Glover'),
          person(3, 'Lovell Adair'),
        ] as any);

      await expect(service.searchPlayers(1, 'Ada Lov', ctx)).resolves.toEqual({
        attendees: [person(1, 'Ada Lovelace'), person(3, 'Lovell Adair')],
        tooBroad: false,
      });
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            conventionId: 1,
            AND: [
              { badgeName: { contains: 'ada', mode: 'insensitive' } },
              { badgeName: { contains: 'lov', mode: 'insensitive' } },
            ],
          },
          select: { id: true, badgeName: true, badgeNumber: true },
        }),
      );
    });

    it('does not search names for fewer than 3 characters', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValueOnce([]);

      await expect(service.searchPlayers(1, 'ad', ctx)).resolves.toEqual({
        attendees: [],
        tooBroad: false,
      });
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledTimes(1);
    });

    it('refuses more than 25 matches as too broad', async () => {
      mockCtx.prisma.attendee.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(
          Array.from({ length: 26 }, (_, i) => person(i, `Sam ${i}`)) as any,
        );

      await expect(service.searchPlayers(1, 'sam', ctx)).resolves.toEqual({
        attendees: [],
        tooBroad: true,
      });
    });

    it('returns exactly 25 matches', async () => {
      const people = Array.from({ length: 25 }, (_, i) =>
        person(i, `Sam ${i}`),
      );
      mockCtx.prisma.attendee.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(people as any);

      await expect(service.searchPlayers(1, 'sam', ctx)).resolves.toEqual({
        attendees: people,
        tooBroad: false,
      });
    });

    it('rejects when the query fails', async () => {
      mockCtx.prisma.attendee.findMany.mockRejectedValue(new Error('db'));

      await expect(service.searchPlayers(1, 'sam', ctx)).rejects.toThrow('db');
    });
  });

  describe('previousPlayers', () => {
    const tablemate = (id: number, badgeName: string, plays: number) => ({
      id,
      badgeName,
      badgeNumber: String(100 + id),
      _count: { players: plays },
    });

    it("queries the convention's attendees who shared a play with the user, leaving out the checkout's badge", async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue([]);

      await service.previousPlayers(2, 9, 7, ctx);

      const playedTogether = {
        checkOut: {
          OR: [
            { attendee: { userId: 9 } },
            { players: { some: { attendee: { userId: 9 } } } },
          ],
        },
      };
      expect(mockCtx.prisma.attendee.findMany).toHaveBeenCalledWith({
        where: {
          conventionId: 2,
          id: { not: 7 },
          players: { some: playedTogether },
        },
        select: {
          id: true,
          badgeName: true,
          badgeNumber: true,
          _count: { select: { players: { where: playedTogether } } },
        },
      });
    });

    // Matching on a null userId would count everyone without an account.
    it('goes by the badge when there is no user', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue([]);

      await service.previousPlayers(2, null, 7, ctx);

      expect(
        mockCtx.prisma.attendee.findMany.mock.calls[0][0]?.where?.players,
      ).toEqual({
        some: {
          checkOut: {
            OR: [
              { attendee: { id: 7 } },
              { players: { some: { attendee: { id: 7 } } } },
            ],
          },
        },
      });
    });

    it('orders by plays together, then name, returning only id, badge name and number', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue([
        tablemate(1, 'Charles Babbage', 1),
        tablemate(2, 'Grace Hopper', 3),
        tablemate(3, 'Alan Turing', 1),
      ] as any);

      await expect(service.previousPlayers(2, 9, 7, ctx)).resolves.toEqual([
        { id: 2, badgeName: 'Grace Hopper', badgeNumber: '102' },
        { id: 3, badgeName: 'Alan Turing', badgeNumber: '103' },
        { id: 1, badgeName: 'Charles Babbage', badgeNumber: '101' },
      ]);
    });

    it('returns at most 12', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue(
        Array.from({ length: 20 }, (_, i) =>
          tablemate(i, `Sam ${String(i).padStart(2, '0')}`, i),
        ) as any,
      );

      const result = await service.previousPlayers(2, 9, 7, ctx);

      expect(result).toHaveLength(12);
      // The most frequent tablemates are the ones kept.
      expect(result[0].id).toBe(19);
      expect(result[11].id).toBe(8);
    });

    it('rejects when the query fails', async () => {
      mockCtx.prisma.attendee.findMany.mockRejectedValue(new Error('db'));

      await expect(service.previousPlayers(2, 9, 7, ctx)).rejects.toThrow('db');
    });
  });
});
