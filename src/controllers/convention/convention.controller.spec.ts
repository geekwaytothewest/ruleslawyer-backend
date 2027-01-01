import { ConventionAdminGuard } from '../../guards/convention/convention-admin.guard';
import { ConventionKioskGuard } from '../../guards/convention/convention-kiosk.guard';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { Test, TestingModule } from '@nestjs/testing';
import { ConventionController } from './convention.controller';
import {
  Context,
  MockContext,
  createMockContext,
} from '../../services/prisma/context';
import {
  BadGatewayException,
  ConflictException,
  ExecutionContext,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { UpdateConventionDto } from './dto/update-convention.dto';
import { CreateAttendeeDto } from './dto/create-attendee.dto';
import { TransferBadgeDto } from './dto/transfer-badge.dto';
import { ReplaceBadgeDto } from './dto/replace-badge.dto';
import { LinkAttendeeUserDto } from './dto/link-attendee-user.dto';
import { CheckInAttendeeDto } from './dto/check-in-attendee.dto';
import { SetPrizeEligibilityDto } from './dto/set-prize-eligibility.dto';
import { createMock } from '@golevelup/ts-jest';
import fastify = require('fastify');
import { ConventionModule } from '../../modules/convention/convention.module';

describe('ConventionController', () => {
  let controller: ConventionController;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      imports: [ConventionModule],
    }).compile();

    controller = module.get<ConventionController>(ConventionController);
    controller.ctx = ctx;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('createConvention', () => {
    it('should return a convention object', async () => {
      const convention = {
        id: 1,
        organizationId: 1,
        name: 'Geekway to the Testing',
        theme: 'Theme to the Testing',
        logo: Buffer.alloc(0),
        logoSquare: Buffer.alloc(0),
        icon: '',
        startDate: new Date(),
        endDate: new Date(),
        registrationUrl: '',
        typeId: 1,
        annual: '',
        size: 3000,
        cancelled: false,
        playAndWinAnnounced: false,
        doorPrizesAnnounced: false,
        playAndWinCollectionId: 1,
        doorPrizeCollectionId: 1,
        playAndWinWinnersAnnounced: false,
        playAndWinWinnersSelected: false,
        tteConventionId: '',
        playAndWinOpen: true,
      };

      mockCtx.prisma.convention.create.mockResolvedValueOnce(convention);

      const createConvention = await controller.createConvention({
        name: 'Geekway to the Testing',
        startDate: new Date().toISOString(),
        endDate: new Date().toISOString(),
        type: {
          connect: {
            id: 1,
          },
        },
        organization: {
          connect: {
            id: 1,
          },
        },
      });

      expect(createConvention?.name).toBe('Geekway to the Testing');
    });

    it('should throw an error', async () => {
      mockCtx.prisma.convention.create.mockImplementationOnce(() => {
        throw new BadGatewayException();
      });

      expect(
        controller.createConvention({
          name: 'Geekway to the Testing',
          startDate: new Date().toISOString(),
          endDate: new Date().toISOString(),
          type: {
            connect: {
              id: 1,
            },
          },
          organization: {
            connect: {
              id: 1,
            },
          },
        }),
      ).rejects.toThrow();
    });
  });

  describe('getConvention', () => {
    it('should return a convention object', async () => {
      const convention = {
        id: 1,
        organizationId: 1,
        name: 'Geekway to the Testing',
        theme: 'Theme to the Testing',
        logo: Buffer.alloc(0),
        logoSquare: Buffer.alloc(0),
        icon: '',
        startDate: new Date(),
        endDate: new Date(),
        registrationUrl: '',
        typeId: 1,
        annual: '',
        size: 3000,
        cancelled: false,
        playAndWinAnnounced: false,
        doorPrizesAnnounced: false,
        playAndWinCollectionId: 1,
        doorPrizeCollectionId: 1,
        playAndWinWinnersAnnounced: false,
        playAndWinWinnersSelected: false,
        tteConventionId: '',
        playAndWinOpen: true,
      };

      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce(convention);

      const getConvention = await controller.getConvention(1);

      expect(getConvention?.id).toBe(1);
    });

    it('should error', () => {
      mockCtx.prisma.convention.findUnique.mockImplementationOnce(() => {
        throw new BadGatewayException();
      });

      expect(controller.getConvention(1)).rejects.toThrow();
    });

    it('should error not found', () => {
      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce(null);

      expect(controller.getConvention(1)).rejects.toThrow();
    });
  });

  describe('updateConvention', () => {
    it('should update', async () => {
      const convention = {
        id: 1,
        organizationId: 1,
        name: 'Geekway to the Testing Again',
        theme: 'Theme to the Testing',
        logo: Buffer.alloc(0),
        logoSquare: Buffer.alloc(0),
        icon: '',
        startDate: new Date(),
        endDate: new Date(),
        registrationUrl: '',
        typeId: 1,
        annual: '',
        size: 3000,
        cancelled: false,
        playAndWinAnnounced: false,
        doorPrizesAnnounced: false,
        playAndWinCollectionId: 1,
        doorPrizeCollectionId: 1,
        playAndWinWinnersAnnounced: false,
        playAndWinWinnersSelected: false,
        tteConventionId: 'fake id',
        playAndWinOpen: true,
      };

      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce({
        organizationId: 1,
      } as any);
      mockCtx.prisma.convention.update.mockResolvedValueOnce(convention);

      const updatedConvention = await controller.updateConvention(1, {
        name: 'Geekway to the Testing Again',
      });

      expect(updatedConvention.name).toBe('Geekway to the Testing Again');
    });

    it('should allow a convention type from the same organization', async () => {
      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce({
        organizationId: 1,
      } as any);
      mockCtx.prisma.conventionType.findUnique.mockResolvedValueOnce({
        organizationId: 1,
      } as any);
      mockCtx.prisma.convention.update.mockResolvedValueOnce({ id: 1 } as any);

      await controller.updateConvention(1, { type: { connect: { id: 5 } } });

      expect(mockCtx.prisma.conventionType.findUnique).toHaveBeenCalledWith({
        where: { id: 5 },
        select: { organizationId: true },
      });
      expect(mockCtx.prisma.convention.update).toHaveBeenCalled();
    });

    it("should reject another organization's convention type", async () => {
      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce({
        organizationId: 1,
      } as any);
      mockCtx.prisma.conventionType.findUnique.mockResolvedValueOnce({
        organizationId: 2,
      } as any);

      await expect(
        controller.updateConvention(1, { type: { connect: { id: 5 } } }),
      ).rejects.toThrow('invalid convention type');
      expect(mockCtx.prisma.convention.update).not.toHaveBeenCalled();
    });

    it('should reject a convention type that does not exist', async () => {
      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce({
        organizationId: 1,
      } as any);
      mockCtx.prisma.conventionType.findUnique.mockResolvedValueOnce(null);

      await expect(
        controller.updateConvention(1, { type: { connect: { id: 5 } } }),
      ).rejects.toThrow('invalid convention type');
      expect(mockCtx.prisma.convention.update).not.toHaveBeenCalled();
    });

    it('should 404 when the convention does not exist', async () => {
      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce(null);

      await expect(
        controller.updateConvention(1, { name: 'x' }),
      ).rejects.toThrow('convention not found');
      expect(mockCtx.prisma.convention.update).not.toHaveBeenCalled();
    });

    it('should strip organization from the body', async () => {
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      const dto = await pipe.transform(
        {
          name: 'Moved',
          organization: { connect: { id: 2 } },
        },
        { type: 'body', metatype: UpdateConventionDto },
      );

      expect(dto).toEqual({ name: 'Moved' });
      expect(dto).not.toHaveProperty('organization');
    });

    it('should accept opening or closing Play and Win, as a boolean only', async () => {
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      const validate = (value: unknown) =>
        pipe.transform(value, { type: 'body', metatype: UpdateConventionDto });

      await expect(validate({ playAndWinOpen: false })).resolves.toEqual({
        playAndWinOpen: false,
      });
      await expect(validate({ playAndWinOpen: 'no' })).rejects.toThrow();
    });
  });

  describe('syncTabletopEventsAttendees', () => {
    it('should import attendees', async () => {
      const convention = {
        id: 1,
        organizationId: 1,
        name: 'Geekway to the Testing Again',
        theme: 'Theme to the Testing',
        logo: Buffer.alloc(0),
        logoSquare: Buffer.alloc(0),
        icon: '',
        startDate: new Date(),
        endDate: new Date(),
        registrationUrl: '',
        typeId: 1,
        annual: '',
        size: 3000,
        cancelled: false,
        playAndWinAnnounced: false,
        doorPrizesAnnounced: false,
        playAndWinCollectionId: 1,
        doorPrizeCollectionId: 1,
        playAndWinWinnersAnnounced: false,
        playAndWinWinnersSelected: false,
        tteConventionId: 'fake id',
        playAndWinOpen: true,
      };

      mockCtx.prisma.attendee.deleteMany.mockResolvedValueOnce({
        count: 10,
      });

      mockCtx.prisma.convention.findUnique.mockResolvedValueOnce(convention);

      const startSpy = jest
        .spyOn(
          controller['conventionService'],
          'startSyncTabletopEventsAttendees',
        )
        .mockReturnValue({ status: 'started', message: 'go' });

      const userData = {
        apiKey: 'fake api key',
        userName: 'fake username',
        password: 'fake password',
      };

      // Launches in the background and returns "started" immediately rather
      // than holding the request open until the import finishes.
      const result = await controller.syncTabletopEventsAttendees(1, userData);

      expect(result.status).toBe('started');
      expect(startSpy).toHaveBeenCalledWith(userData, 1, controller['ctx']);
    });
  });

  describe('createAttendee', () => {
    it('should create an attendee', async () => {
      mockCtx.prisma.attendee.create.mockResolvedValue({
        id: 1,
        conventionId: 1,
        badgeNumber: '1',
        barcode: '*000001*',
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        pronounsId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        userId: null,
        badgeTypeId: 1,
        email: 'test@geekway.com',
        checkedIn: false,
        printed: false,
        registrationCode: 'fakecode',
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      });

      const attendee = await controller.createAttendee(1, {
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        badgeNumber: '1',
        barcode: '*000001*',
        convention: {
          connect: { id: 1 },
        },
        tteBadgeNumber: 1,
        email: 'test@geekway.com',
      });

      expect(attendee?.id).toBe(1);
    });

    it('should reject a mismatched convention id', async () => {
      mockCtx.prisma.attendee.create.mockResolvedValue({
        id: 1,
        conventionId: 1,
        badgeNumber: '1',
        barcode: '*000001*',
        tteBadgeNumber: 1,
        tteBadgeId: 'xxx',
        pronounsId: 1,
        badgeName: 'asdf',
        badgeFirstName: 'asdf',
        badgeLastName: 'asdf',
        legalName: 'asdf',
        userId: null,
        badgeTypeId: 1,
        email: 'test@geekway.com',
        checkedIn: false,
        printed: false,
        registrationCode: 'fakecode',
        merch: null,
        eligibleForPrizes: true,
        lostBadge: false,
      });

      await expect(
        controller.createAttendee(1, {
          badgeName: 'asdf',
          badgeFirstName: 'asdf',
          badgeLastName: 'asdf',
          legalName: 'asdf',
          badgeNumber: '1',
          barcode: '*000001*',
          convention: {
            connect: { id: 2 },
          },
          tteBadgeNumber: 1,
          email: 'test@geekway.com',
        }),
      ).rejects.toThrow('convention id mismatch');
    });

    it('should strip user and badgeType connects from the body', async () => {
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      const dto = await pipe.transform(
        {
          convention: { connect: { id: 1 } },
          badgeName: 'asdf',
          badgeFirstName: 'asdf',
          badgeLastName: 'asdf',
          legalName: 'asdf',
          badgeNumber: '1',
          barcode: '*000001*',
          user: { connect: { id: 99 } },
          badgeType: { connect: { id: 99 } },
        },
        { type: 'body', metatype: CreateAttendeeDto },
      );

      expect(dto).not.toHaveProperty('user');
      expect(dto).not.toHaveProperty('badgeType');
      expect(dto.badgeNumber).toBe('1');
    });
  });

  describe('exportBadgeFile', () => {
    it('should export a csv', async () => {
      mockCtx.prisma.attendee.findMany.mockResolvedValue([
        {
          id: 1,
          conventionId: 1,
          badgeNumber: '1',
          barcode: '*000001*',
          tteBadgeNumber: 1,
          tteBadgeId: 'xxx',
          pronounsId: 1,
          badgeName: 'asdf',
          badgeFirstName: 'asdf',
          badgeLastName: 'asdf',
          legalName: 'asdf',
          userId: null,
          badgeTypeId: 1,
          email: 'test@geekway.com',
          checkedIn: false,
          printed: false,
          registrationCode: 'fakecode',
          merch: null,
          eligibleForPrizes: true,
          lostBadge: false,
        },
        {
          id: 1,
          conventionId: 1,
          badgeNumber: '2',
          barcode: '*000002*',
          tteBadgeNumber: 2,
          tteBadgeId: 'xxx',
          pronounsId: 1,
          badgeName: 'asdf',
          badgeFirstName: 'asdf',
          badgeLastName: 'asdf',
          legalName: 'asdf',
          userId: null,
          badgeTypeId: 1,
          email: 'test@geekway.com',
          checkedIn: false,
          printed: false,
          registrationCode: 'fakecode',
          merch: null,
          eligibleForPrizes: true,
          lostBadge: false,
        },
      ]);

      expect(controller.exportBadgeFile(1)).resolves.toBeTruthy();
    });
  });

  describe('getConventions', () => {
    it('should return the conventions visible to the user', async () => {
      mockCtx.prisma.convention.findMany.mockResolvedValue([{ id: 1 }] as any);

      const cons = await controller.getConventions({ id: 1 });

      expect(cons.length).toBe(1);
    });
  });

  describe('importAttendeesCSV', () => {
    it('should reject when the file is missing', async () => {
      const execCtx = createMock<ExecutionContext>({
        switchToHttp: () => ({
          getRequest: () => ({
            file: () => null,
          }),
        }),
      });

      const req = execCtx.switchToHttp().getRequest() as fastify.FastifyRequest;

      await expect(controller.importAttendeesCSV(req, 1)).rejects.toThrow(
        'missing file',
      );
    });

    it('should import attendees from the uploaded csv', async () => {
      const execCtx = createMock<ExecutionContext>({
        switchToHttp: () => ({
          getRequest: () => ({
            file: () => ({
              toBuffer: () => Buffer.from('Ada,Lovelace,101\n'),
            }),
          }),
        }),
      });

      const req = execCtx.switchToHttp().getRequest() as fastify.FastifyRequest;

      const startSpy = jest
        .spyOn(controller['conventionService'], 'startImportAttendeesCSV')
        .mockReturnValue({ status: 'started', message: 'go' });

      // The controller still reads the upload into a buffer synchronously,
      // then hands it to the background launcher and returns "started".
      const result = await controller.importAttendeesCSV(req, 1);

      expect(result.status).toBe('started');
      expect(startSpy).toHaveBeenCalledWith(
        Buffer.from('Ada,Lovelace,101\n'),
        1,
        controller['ctx'],
      );
    });
  });

  describe('attachCollection', () => {
    it('should attach a collection to the convention', async () => {
      mockCtx.prisma.convention.findUnique.mockResolvedValue({
        organizationId: 1,
      } as any);
      mockCtx.prisma.collection.findUnique.mockResolvedValue({
        organizationId: 1,
      } as any);
      mockCtx.prisma.conventionCollections.create.mockResolvedValue({
        conventionId: 1,
        collectionId: 2,
      } as any);

      const result = await controller.attachCollection(1, 2);

      expect(result.collectionId).toBe(2);
    });
  });

  describe('detachCollection', () => {
    it('should detach a collection from the convention', async () => {
      mockCtx.prisma.conventionCollections.delete.mockResolvedValue({
        conventionId: 1,
        collectionId: 2,
      } as any);

      const result = await controller.detachCollection(1, 2);

      expect(result.collectionId).toBe(2);
    });
  });

  describe('transferBadge', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const validate = (body: any) =>
      pipe.transform(body, { type: 'body', metatype: TransferBadgeDto });
    const dashboardBody = {
      fromBadgeNumber: '101',
      newBadgeName: 'Grace Hopper',
      newBadgeFirstName: '',
      newBadgeLastName: '',
      newBadgeLegalName: '',
      newBadgePronounsId: null,
      newBadgeEmail: null,
    };

    it('accepts the dashboard payload', async () => {
      await expect(validate(dashboardBody)).resolves.toMatchObject(
        dashboardBody,
      );
    });

    it('coerces a numeric badge number to a string', async () => {
      const dto = await validate({ ...dashboardBody, fromBadgeNumber: 101 });
      expect(dto.fromBadgeNumber).toBe('101');
    });

    it('accepts an empty email string', async () => {
      await expect(
        validate({ ...dashboardBody, newBadgeEmail: '' }),
      ).resolves.toBeDefined();
    });

    it.each([
      ['an invalid email', { newBadgeEmail: 'not-an-email' }],
      ['a non-integer pronouns id', { newBadgePronounsId: 'he/him' }],
      ['a missing badge number', { fromBadgeNumber: undefined }],
      ['an empty badge number', { fromBadgeNumber: '' }],
      ['an object badge number', { fromBadgeNumber: { not: '1' } }],
      ['a non-string name', { newBadgeName: 5 }],
      ['free-text pronouns', { newBadgePronouns: 'custom' }],
      ['an unknown field', { userId: 1 }],
    ])('rejects %s', async (_label, patch) => {
      await expect(validate({ ...dashboardBody, ...patch })).rejects.toThrow();
    });

    it('maps fields, nulls an empty email, and disconnects the user', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValueOnce({ id: 1 } as any);

      await controller.transferBadge('3', {
        ...dashboardBody,
        newBadgeEmail: '',
        newBadgePronounsId: 4,
      });

      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: {
          conventionId_badgeNumber: { conventionId: 3, badgeNumber: '101' },
        },
        data: {
          badgeFirstName: '',
          badgeLastName: '',
          legalName: '',
          badgeName: 'Grace Hopper',
          email: null,
          pronouns: { connect: { id: 4 } },
          user: { disconnect: true },
          tteBadgeNumber: null,
        },
      });
    });

    it('falls back to Prefer Not To Say without a pronouns id', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValueOnce({ id: 1 } as any);
      mockCtx.prisma.pronouns.findMany.mockResolvedValueOnce([]);

      await controller.transferBadge('3', dashboardBody);

      const call = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(call.data.pronouns.connectOrCreate.where).toEqual({
        pronouns: 'Prefer Not To Say',
      });
    });
  });

  describe('replaceBadge', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const validate = (body: any) =>
      pipe.transform(body, { type: 'body', metatype: ReplaceBadgeDto });

    it('coerces the numeric dashboard payload to strings', async () => {
      await expect(
        validate({ fromBadgeNumber: 101, toBadgeNumber: 202 }),
      ).resolves.toEqual({ fromBadgeNumber: '101', toBadgeNumber: '202' });
    });

    it('accepts string badge numbers', async () => {
      await expect(
        validate({ fromBadgeNumber: '101', toBadgeNumber: '202' }),
      ).resolves.toEqual({ fromBadgeNumber: '101', toBadgeNumber: '202' });
    });

    it.each([
      ['a missing toBadgeNumber', { fromBadgeNumber: '101' }],
      ['an empty badge number', { fromBadgeNumber: '', toBadgeNumber: '2' }],
      [
        'an object badge number',
        { fromBadgeNumber: { in: ['1'] }, toBadgeNumber: '2' },
      ],
      [
        'an unknown field',
        { fromBadgeNumber: '1', toBadgeNumber: '2', conventionId: 9 },
      ],
    ])('rejects %s', async (_label, body) => {
      await expect(validate(body)).rejects.toThrow();
    });
  });

  describe('searchUsers', () => {
    it('returns the matching users', async () => {
      const users = [{ id: 7, email: 'ada@example.com', name: 'Ada' }];
      mockCtx.prisma.user.findMany.mockResolvedValueOnce(users as any);

      await expect(controller.searchUsers('ada')).resolves.toBe(users);
    });

    it('does not query for a short search', async () => {
      await expect(controller.searchUsers('ad')).resolves.toEqual([]);
      expect(mockCtx.prisma.user.findMany).not.toHaveBeenCalled();
    });
  });

  describe('checkInAttendee', () => {
    const body = { badgeNumber: '42' };

    beforeEach(() => {
      mockCtx.prisma.convention.findFirst.mockResolvedValue({ id: 3 } as any);
    });

    it("refuses when the convention isn't running", async () => {
      mockCtx.prisma.convention.findFirst.mockResolvedValue(null);

      await expect(controller.checkInAttendee(3, body)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(mockCtx.prisma.convention.findFirst).toHaveBeenCalledWith({
        where: {
          id: 3,
          cancelled: false,
          startDate: { lte: expect.any(Date) },
          endDate: { gte: expect.any(Date) },
        },
        select: { id: true },
      });
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it.each([false, true])(
      'only sets the checkedIn flag (already checked in: %s)',
      async (checkedIn) => {
        mockCtx.prisma.attendee.findUnique.mockResolvedValue({
          id: 5,
          conventionId: 3,
          badgeName: 'Ada Lovelace',
          checkedIn,
        } as any);

        await expect(controller.checkInAttendee(3, body)).resolves.toEqual({
          success: true,
          badgeName: 'Ada Lovelace',
        });
        expect(mockCtx.prisma.attendee.findUnique).toHaveBeenCalledWith({
          where: {
            conventionId_badgeNumber: { conventionId: 3, badgeNumber: '42' },
          },
        });
        expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
          where: { id: 5 },
          data: { checkedIn: true },
        });
      },
    );

    it.each([
      ['the badge number is unknown', null],
      [
        'the badge was lost and replaced',
        { id: 5, badgeName: 'Ada Lovelace (Lost Badge)', lostBadge: true },
      ],
    ])('responds NotFound when %s', async (_, attendee) => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue(attendee as any);

      await expect(controller.checkInAttendee(3, body)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    const validate = (value: unknown) =>
      new ValidationPipe({ whitelist: true, transform: true }).transform(
        value,
        { type: 'body', metatype: CheckInAttendeeDto },
      );

    it('checks in by QR code, within the convention', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue({
        id: 5,
        badgeName: 'Ada Lovelace',
      } as any);

      await expect(
        controller.checkInAttendee(3, { qrCode: 'A1B2' }),
      ).resolves.toEqual({ success: true, badgeName: 'Ada Lovelace' });
      expect(mockCtx.prisma.attendee.findFirst).toHaveBeenCalledWith({
        where: { conventionId: 3, registrationCode: 'A1B2', lostBadge: false },
      });
      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { checkedIn: true },
      });
    });

    it('responds NotFound when the QR code is unknown', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(null);

      await expect(
        controller.checkInAttendee(3, { qrCode: 'A1B2' }),
      ).rejects.toThrow('No attendee matches that QR code.');
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('accepts a QR code instead of a badge number', async () => {
      await expect(validate({ qrCode: ' A1B2 ' })).resolves.toEqual({
        qrCode: 'A1B2',
      });
    });

    it('trims the badge number', async () => {
      await expect(validate({ badgeNumber: ' 42 ' })).resolves.toEqual({
        badgeNumber: '42',
      });
    });

    it.each([
      {},
      { badgeNumber: '  ' },
      { badgeNumber: 42 },
      { qrCode: ' ' },
      { qrCode: null },
      { qrCode: { not: '' } },
    ])('rejects the body %j', async (value) => {
      await expect(validate(value)).rejects.toThrow();
    });

    it('needs the kiosk guard', () => {
      expect(
        Reflect.getMetadata(
          '__guards__',
          ConventionController.prototype.checkInAttendee,
        ),
      ).toEqual([JwtAuthGuard, ConventionKioskGuard]);
    });
  });

  describe('setPrizeEligibility', () => {
    it.each([true, false])('sets the flag to %s', async (eligibleForPrizes) => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue({
        id: 5,
        conventionId: 3,
      } as any);

      await controller.setPrizeEligibility('3', 5, { eligibleForPrizes });

      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { eligibleForPrizes },
      });
    });

    it.each([
      ['missing', null],
      ['at another convention', { id: 5, conventionId: 4 }],
    ])('rejects an attendee that is %s', async (_, attendee) => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue(attendee as any);

      await expect(
        controller.setPrizeEligibility('3', 5, { eligibleForPrizes: true }),
      ).rejects.toThrow('attendee not found');
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it.each([{}, { eligibleForPrizes: 'false' }, { eligibleForPrizes: null }])(
      'rejects the body %j',
      async (body) => {
        await expect(
          new ValidationPipe({ whitelist: true, transform: true }).transform(
            body,
            { type: 'body', metatype: SetPrizeEligibilityDto },
          ),
        ).rejects.toThrow();
      },
    );

    it('is for convention and organization admins only', () => {
      expect(
        Reflect.getMetadata(
          '__guards__',
          ConventionController.prototype.setPrizeEligibility,
        ),
      ).toEqual([JwtAuthGuard, ConventionAdminGuard]);
    });
  });

  describe('syncTabletopEventsAttendee', () => {
    it('syncs the attendee in the path', async () => {
      const spy = jest
        .spyOn(controller['conventionService'], 'syncTabletopEventsAttendee')
        .mockResolvedValue();
      const credentials = { userName: 'ada', password: 'p', apiKey: 'k' };

      await controller.syncTabletopEventsAttendee('3', 5, credentials);

      expect(spy).toHaveBeenCalledWith(credentials, 3, 5, controller.ctx);
    });

    it('is limited to convention admins', () => {
      expect(
        Reflect.getMetadata(
          '__guards__',
          ConventionController.prototype.syncTabletopEventsAttendee,
        ),
      ).toEqual([JwtAuthGuard, ConventionAdminGuard]);
    });
  });

  describe('linkAttendeeUser', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const validate = (body: any) =>
      pipe.transform(body, { type: 'body', metatype: LinkAttendeeUserDto });

    const attendee = { id: 5, conventionId: 3, userId: null } as any;
    const user = { id: 7, email: 'ada@example.com', name: 'Ada' } as any;
    const prismaError = (code: string) =>
      new Prisma.PrismaClientKnownRequestError('race', {
        code,
        clientVersion: 'test',
      });

    beforeEach(() => {
      // Run interactive transactions against the same mock client.
      mockCtx.prisma.$transaction.mockImplementation((cb: any) =>
        cb(mockCtx.prisma),
      );
    });

    it.each([[{ userId: 7 }], [{ userId: null }]])(
      'accepts %p',
      async (body) => {
        await expect(validate(body)).resolves.toEqual(body);
      },
    );

    it.each([
      ['a missing userId', {}],
      ['a string userId', { userId: 'ada@example.com' }],
      ['a fractional userId', { userId: 1.5 }],
      ['a non-positive userId', { userId: 0 }],
      ['a nested connect', { userId: { connect: { id: 7 } } }],
      ['an unknown field', { userId: 7, badgeName: 'x' }],
    ])('rejects %s', async (_label, body) => {
      await expect(validate(body)).rejects.toThrow();
    });

    it('404s an attendee of another convention', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce({
        ...attendee,
        conventionId: 4,
      });

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('404s a missing attendee', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce(null);

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('unlinks without touching permissions', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce({
        ...attendee,
        userId: 7,
      });
      mockCtx.prisma.attendee.update.mockResolvedValueOnce(attendee);

      await controller.linkAttendeeUser('3', 5, { userId: null });

      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { user: { disconnect: true } },
      });
      expect(
        mockCtx.prisma.userConventionPermissions.upsert,
      ).not.toHaveBeenCalled();
    });

    it('404s a missing user', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce(attendee);
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(null);

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('409s a user who holds another badge at the convention', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce(attendee);
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(user);
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce({
        id: 9,
        badgeNumber: '101',
      } as any);

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).rejects.toThrow(
        new ConflictException(
          'ada@example.com is already linked to badge #101 at this convention.',
        ),
      );
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('links the user and grants attendee access in one transaction', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce(attendee);
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(user);
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce(null);
      mockCtx.prisma.attendee.update.mockResolvedValueOnce({
        ...attendee,
        userId: 7,
      });

      const result = await controller.linkAttendeeUser('3', 5, { userId: 7 });

      expect(result).toMatchObject({ id: 5, userId: 7 });
      expect(mockCtx.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { user: { connect: { id: 7 } } },
      });
      expect(
        mockCtx.prisma.userConventionPermissions.upsert,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conventionId: { userId: 7, conventionId: 3 } },
          update: { attendee: true },
        }),
      );
    });

    it('re-links the badge the user already holds', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce({
        ...attendee,
        userId: 7,
      });
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(user);
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce({
        ...attendee,
        userId: 7,
      });
      mockCtx.prisma.attendee.update.mockResolvedValueOnce(attendee);

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).resolves.toBeDefined();
    });

    it('maps a concurrent link (P2002) to Conflict', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce(attendee);
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(user);
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce(null);
      mockCtx.prisma.attendee.update.mockRejectedValueOnce(
        prismaError('P2002'),
      );

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(
        mockCtx.prisma.userConventionPermissions.upsert,
      ).not.toHaveBeenCalled();
    });

    it('rethrows other Prisma errors', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValueOnce(attendee);
      mockCtx.prisma.user.findUnique.mockResolvedValueOnce(user);
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce(null);
      const fkError = prismaError('P2003');
      mockCtx.prisma.attendee.update.mockRejectedValueOnce(fkError);

      await expect(
        controller.linkAttendeeUser('3', 5, { userId: 7 }),
      ).rejects.toBe(fkError);
    });
  });
});
