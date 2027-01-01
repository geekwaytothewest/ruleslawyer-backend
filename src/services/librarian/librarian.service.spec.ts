import { ConflictException, NotFoundException } from '@nestjs/common';
import { CheckOutService } from '../check-out/check-out.service';
import { Context, MockContext, createMockContext } from '../prisma/context';
import { LibrarianService } from './librarian.service';

describe('LibrarianService', () => {
  const checkOutService = { checkOut: jest.fn(), checkIn: jest.fn() };
  const user = { id: 9 };
  const copy = { id: 10, barcode: '42', barcodeLabel: '5', collectionId: 2 };
  let service: LibrarianService;
  let mockCtx: MockContext;
  let ctx: Context;

  const checkOut = (overrideLimit = false) =>
    service.checkOut(3, '42', { badge: 'B1', overrideLimit }, user, ctx);

  beforeEach(() => {
    jest.resetAllMocks();
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    service = new LibrarianService(
      checkOutService as unknown as CheckOutService,
    );
    mockCtx.prisma.convention.findUnique.mockResolvedValue({
      organizationId: 7,
    } as any);
    mockCtx.prisma.copy.findMany.mockResolvedValue([copy] as any);
  });

  it.each([
    ['recentCheckOuts' as const, 'desc'],
    ['longestCheckOuts' as const, 'asc'],
  ])('%s lists only games out at the convention', async (method, order) => {
    await service[method](3, ctx);

    const query = mockCtx.prisma.checkOut.findMany.mock.calls[0][0];
    expect(query).toMatchObject({
      where: { checkIn: null, attendee: { conventionId: 3 } },
      orderBy: { checkOut: order },
      take: 10,
    });
    expect(query?.select?.attendee).toEqual({
      select: { id: true, badgeName: true, badgeNumber: true },
    });
  });

  it('searches the collections at the convention', async () => {
    await service.searchCopies(3, '0042', ctx);

    const query = mockCtx.prisma.copy.findMany.mock.calls[0][0];
    expect(query?.where).toMatchObject({
      collection: { conventions: { some: { conventionId: 3 } } },
    });
    expect(query?.where?.OR).toEqual(
      expect.arrayContaining([
        { barcodeLabel: { in: ['42', '0042'] } },
        { barcode: { in: ['42', '0042'] } },
      ]),
    );
  });

  describe('finding a copy', () => {
    const foundId = async (code: string) => {
      await service.copy(3, code, ctx);
      return mockCtx.prisma.copy.findUniqueOrThrow.mock.calls[0][0].where.id;
    };

    it("looks in the convention's organization", async () => {
      await expect(foundId('42')).resolves.toBe(10);
      expect(mockCtx.prisma.copy.findMany.mock.calls[0][0]?.where).toEqual(
        expect.objectContaining({ organizationId: 7 }),
      );
    });

    it('ignores leading zeroes', async () => {
      await expect(foundId('00042')).resolves.toBe(10);
    });

    it('finds codes that are not numbers', async () => {
      mockCtx.prisma.copy.findMany.mockResolvedValue([
        { ...copy, barcode: 'GW-7' },
      ] as any);
      await expect(foundId('GW-7')).resolves.toBe(10);
    });

    it("prefers a barcode over another copy's label", async () => {
      mockCtx.prisma.copy.findMany.mockResolvedValue([
        { ...copy, id: 11, barcode: '99', barcodeLabel: '42' },
        copy,
      ] as any);
      await expect(foundId('42')).resolves.toBe(10);
    });

    it('rejects an unknown copy or convention', async () => {
      mockCtx.prisma.copy.findMany.mockResolvedValue([]);
      await expect(service.copy(3, '1', ctx)).rejects.toThrow(
        new NotFoundException('copy not found'),
      );
      mockCtx.prisma.convention.findUnique.mockResolvedValue(null);
      await expect(service.copy(3, '1', ctx)).rejects.toThrow(
        new NotFoundException('convention not found'),
      );
    });
  });

  describe('checkOut', () => {
    it('checks the copy out, falling back to the badge number', async () => {
      mockCtx.prisma.attendee.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ barcode: 'bc', lostBadge: false } as any);
      checkOutService.checkOut.mockResolvedValue({ id: 50 });

      await checkOut(true);

      expect(
        mockCtx.prisma.attendee.findFirst.mock.calls.map((c) => c[0]?.where),
      ).toEqual([
        { conventionId: 3, barcode: 'B1' },
        { conventionId: 3, badgeNumber: 'B1' },
      ]);
      expect(checkOutService.checkOut).toHaveBeenCalledWith(
        2,
        '42',
        3,
        'bc',
        true,
        ctx,
        user,
      );
      expect(
        mockCtx.prisma.checkOut.findUniqueOrThrow.mock.calls[0][0].where,
      ).toEqual({ id: 50 });
    });

    it('rejects an unknown badge', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue(null);
      await expect(checkOut()).rejects.toThrow(
        new NotFoundException('attendee not found'),
      );
    });

    it('rejects a lost badge, even with the limit overridden', async () => {
      mockCtx.prisma.attendee.findFirst.mockResolvedValue({
        barcode: 'bc',
        lostBadge: true,
      } as any);
      await expect(checkOut(true)).rejects.toThrow(
        new ConflictException('badge reported lost'),
      );
      expect(checkOutService.checkOut).not.toHaveBeenCalled();
    });
  });

  it('checks a copy in', async () => {
    checkOutService.checkIn.mockResolvedValue({ id: 50 });
    await service.checkIn(3, '0042', ctx);

    expect(checkOutService.checkIn).toHaveBeenCalledWith(2, '42', ctx);
    expect(
      mockCtx.prisma.checkOut.findUniqueOrThrow.mock.calls[0][0].where,
    ).toEqual({ id: 50 });
  });
});
