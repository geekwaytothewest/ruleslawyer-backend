import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { QrController } from './qr.controller';
import { QrModule } from '../../modules/qr/qr.module';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import {
  Context,
  MockContext,
  createMockContext,
} from '../../services/prisma/context';

describe('QrController', () => {
  let controller: QrController;
  let mockCtx: MockContext;
  let ctx: Context;

  const body = { qrCode: 'ABC123', name: 'Ada Lovelace', badgeNumber: '42' };
  const req = { user: { user: { id: 9, email: 'ada@geekway.com' } } };
  const unclaimedBadge = {
    id: 5,
    conventionId: 2,
    userId: null,
    badgeName: 'Ada Lovelace',
  } as any;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      imports: [QrModule],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<QrController>(QrController);
    controller.ctx = ctx;

    // Run interactive transactions against the same mock client.
    mockCtx.prisma.$transaction.mockImplementation((cb: any) =>
      cb(mockCtx.prisma),
    );
  });

  const prismaError = (code: string) =>
    new Prisma.PrismaClientKnownRequestError('race', {
      code,
      clientVersion: 'test',
    });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('connectBadgeToAttendee', () => {
    it('links the badge to the user and grants attendee access', async () => {
      mockCtx.prisma.attendee.findFirst
        .mockResolvedValueOnce(unclaimedBadge) // QR lookup
        .mockResolvedValueOnce(null); // user not yet registered at this con
      mockCtx.prisma.attendee.update.mockResolvedValue({
        ...unclaimedBadge,
        userId: 9,
      });
      mockCtx.prisma.userConventionPermissions.upsert.mockResolvedValue(
        {} as any,
      );

      const result = await controller.connectBadgeToAttendee(body, req);

      expect(result).toEqual({ success: true });
      expect(mockCtx.prisma.attendee.findFirst).toHaveBeenNthCalledWith(1, {
        where: {
          registrationCode: 'ABC123',
          badgeNumber: '42',
          lostBadge: false,
        },
      });
      expect(mockCtx.prisma.attendee.findFirst).toHaveBeenNthCalledWith(2, {
        where: { userId: 9, conventionId: 2 },
      });
      expect(mockCtx.prisma.attendee.update).toHaveBeenCalledWith({
        where: { id: 5, userId: null },
        data: { user: { connect: { id: 9 } }, checkedIn: true },
      });
      // Only the attendee flag is touched on update so existing staff roles survive.
      expect(
        mockCtx.prisma.userConventionPermissions.upsert,
      ).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_conventionId: { userId: 9, conventionId: 2 } },
          update: { attendee: true },
        }),
      );
    });

    it('throws NotFound when no attendee matches the submitted details', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce(null);

      await expect(
        controller.connectBadgeToAttendee(body, req),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('throws Conflict when the badge is already linked to a user', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValueOnce({
        ...unclaimedBadge,
        userId: 3,
      });

      await expect(
        controller.connectBadgeToAttendee(body, req),
      ).rejects.toThrow('This badge has already been registered to a user.');
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
    });

    it('throws Conflict when the user already holds a badge at this convention', async () => {
      mockCtx.prisma.attendee.findFirst
        .mockResolvedValueOnce(unclaimedBadge)
        .mockResolvedValueOnce({ id: 8, conventionId: 2, userId: 9 } as any);

      await expect(
        controller.connectBadgeToAttendee(body, req),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(mockCtx.prisma.attendee.update).not.toHaveBeenCalled();
      expect(
        mockCtx.prisma.userConventionPermissions.upsert,
      ).not.toHaveBeenCalled();
    });

    it('runs both writes inside a single transaction', async () => {
      mockCtx.prisma.attendee.findFirst
        .mockResolvedValueOnce(unclaimedBadge)
        .mockResolvedValueOnce(null);

      await controller.connectBadgeToAttendee(body, req);

      expect(mockCtx.prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it.each(['P2025', 'P2002'])(
      'maps a concurrent-claim Prisma error (%s) to Conflict',
      async (code) => {
        mockCtx.prisma.attendee.findFirst
          .mockResolvedValueOnce(unclaimedBadge)
          .mockResolvedValueOnce(null);
        mockCtx.prisma.attendee.update.mockRejectedValue(prismaError(code));

        await expect(
          controller.connectBadgeToAttendee(body, req),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(
          mockCtx.prisma.userConventionPermissions.upsert,
        ).not.toHaveBeenCalled();
      },
    );

    it('rethrows other Prisma errors instead of reporting a conflict', async () => {
      mockCtx.prisma.attendee.findFirst
        .mockResolvedValueOnce(unclaimedBadge)
        .mockResolvedValueOnce(null);
      const fkError = prismaError('P2003');
      mockCtx.prisma.attendee.update.mockRejectedValue(fkError);

      await expect(controller.connectBadgeToAttendee(body, req)).rejects.toBe(
        fkError,
      );
    });

    it('rethrows unrelated errors from the transaction', async () => {
      mockCtx.prisma.attendee.findFirst
        .mockResolvedValueOnce(unclaimedBadge)
        .mockResolvedValueOnce(null);
      mockCtx.prisma.userConventionPermissions.upsert.mockRejectedValue(
        new Error('db down'),
      );

      await expect(
        controller.connectBadgeToAttendee(body, req),
      ).rejects.toThrow('db down');
    });
  });
});
