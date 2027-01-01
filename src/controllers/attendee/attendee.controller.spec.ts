import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { UpdateAttendeeDto } from './dto/update-attendee.dto';
import { Test, TestingModule } from '@nestjs/testing';
import { AttendeeController } from './attendee.controller';
import { AttendeeModule } from '../../modules/attendee/attendee.module';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { AttendeeGuard } from '../../guards/attendee/attendee.guard';
import {
  Context,
  MockContext,
  createMockContext,
} from '../../services/prisma/context';

describe('AttendeeController', () => {
  let controller: AttendeeController;
  let mockCtx: MockContext;
  let ctx: Context;

  const attendee = {
    id: 5,
    conventionId: 1,
    badgeFirstName: 'Ada',
    badgeLastName: 'Lovelace',
  } as any;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      imports: [AttendeeModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .overrideGuard(AttendeeGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<AttendeeController>(AttendeeController);
    controller.ctx = ctx;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getAttendeeById', () => {
    it('returns the attendee without the registration code, looking it up by numeric id', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue({
        ...attendee,
        registrationCode: 'ABC123',
      });

      const result = await controller.getAttendeeById('5');

      expect(result).toEqual(attendee);
      expect(JSON.stringify(result)).not.toContain('registrationCode');
      expect(mockCtx.prisma.attendee.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 5 } }),
      );
    });

    it('returns null when the attendee does not exist', async () => {
      mockCtx.prisma.attendee.findUnique.mockResolvedValue(null);

      await expect(controller.getAttendeeById('5')).resolves.toBeNull();
    });
  });

  describe('updateAttendee', () => {
    it('updates the attendee by numeric id with the request body', async () => {
      const data = { badgeFirstName: 'Grace' };
      const updated = { ...attendee, ...data };
      mockCtx.prisma.attendee.update.mockResolvedValue(updated);

      const result = await controller.updateAttendee('5', data);

      expect(result).toBe(updated);
      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data,
      });
    });

    it('rejects when the update fails', async () => {
      mockCtx.prisma.attendee.update.mockRejectedValue(new Error('boom'));

      await expect(
        controller.updateAttendee('5', { badgeFirstName: 'Grace' }),
      ).rejects.toThrow('boom');
    });

    it('maps the dashboard payload onto scalar fields and the pronouns relation', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue(attendee);

      await controller.updateAttendee('5', {
        badgeName: 'Grace H',
        badgeFirstName: 'Grace',
        badgeLastName: 'Hopper',
        legalName: 'Grace Hopper',
        badgeNumber: '101',
        barcode: '*000101*',
        pronounsId: 3,
        email: 'grace@example.com',
      });

      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: {
          badgeName: 'Grace H',
          badgeFirstName: 'Grace',
          badgeLastName: 'Hopper',
          legalName: 'Grace Hopper',
          badgeNumber: '101',
          barcode: '*000101*',
          pronouns: { connect: { id: 3 } },
          email: 'grace@example.com',
        },
      });
    });

    it.each([
      [true, { tteBadgeNumber: null }],
      [false, {}],
    ])(
      'maps disconnectTte: %s onto the badge number only',
      async (disconnectTte, expected) => {
        mockCtx.prisma.attendee.update.mockResolvedValue(attendee);

        await controller.updateAttendee('5', { disconnectTte });

        expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
          where: { id: 5 },
          data: expected,
        });
      },
    );

    it('clears pronouns and email when sent null / empty', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue(attendee);

      await controller.updateAttendee('5', { pronounsId: null, email: '' });

      const args = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(args.data.pronouns).toEqual({ disconnect: true });
      expect(args.data.email).toBeNull();
    });

    it('leaves pronouns untouched when pronounsId is omitted', async () => {
      mockCtx.prisma.attendee.update.mockResolvedValue(attendee);

      await controller.updateAttendee('5', { badgeName: 'Grace H' });

      const args = mockCtx.prisma.attendee.update.mock.calls[0][0] as any;
      expect(args.data).not.toHaveProperty('pronouns');
    });
  });

  // Runs the same ValidationPipe configuration the route uses against the DTO,
  // to pin down that nested Prisma writes are refused rather than passed on.
  describe('UpdateAttendeeDto validation', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    const validate = (body: unknown) =>
      pipe.transform(body, { type: 'body', metatype: UpdateAttendeeDto });

    it('accepts the dashboard payload', async () => {
      await expect(
        validate({
          badgeName: 'Grace H',
          badgeFirstName: 'Grace',
          badgeLastName: 'Hopper',
          legalName: 'Grace Hopper',
          badgeNumber: '101',
          barcode: '*000101*',
          pronounsId: null,
          email: '',
        }),
      ).resolves.toBeInstanceOf(UpdateAttendeeDto);
    });

    it.each([
      ['copies (prize winner)', { copies: { connect: { id: 1 } } }],
      ['checkOuts', { checkOuts: { create: { checkOut: new Date() } } }],
      ['players', { players: { create: { wantToWin: true } } }],
      ['convention', { convention: { connect: { id: 2 } } }],
      ['user', { user: { connect: { id: 2 } } }],
      ['eligibleForPrizes', { eligibleForPrizes: true }],
      ['registrationCode', { registrationCode: 'ABC' }],
    ])('rejects %s', async (_label, body) => {
      await expect(validate(body)).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a malformed email', async () => {
      await expect(validate({ email: 'not-an-email' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a non-integer pronounsId', async () => {
      await expect(validate({ pronounsId: 'he/him' })).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
