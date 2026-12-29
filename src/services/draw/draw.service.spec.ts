import { Context, MockContext, createMockContext } from '../prisma/context';
import { DrawService } from './draw.service';

describe('DrawService', () => {
  const scope = { conventionId: 1, collectionId: 2 };
  let service: DrawService;
  let mockCtx: MockContext;
  let ctx: Context;

  const mockCollection = ({
    collection = {},
    convention = {},
  }: { collection?: object; convention?: object } = {}) =>
    mockCtx.prisma.conventionCollections.findUnique.mockResolvedValue({
      collection: {
        id: 2,
        organizationId: 1,
        allowWinning: true,
        archived: false,
        ...collection,
      },
      convention: { organizationId: 1, playAndWinOpen: false, ...convention },
    } as any);

  const mockEntries = () => {
    mockCtx.prisma.copy.findMany
      .mockResolvedValueOnce([
        { id: 10, gameId: 1, barcodeLabel: '10', game: { id: 1, name: 'A' } },
        { id: 20, gameId: 2, barcodeLabel: '20', game: { id: 2, name: 'B' } },
      ] as any)
      .mockResolvedValueOnce([]);
    mockCtx.prisma.checkOut.findMany.mockResolvedValue([
      {
        id: 100,
        checkOut: new Date('2026-01-01T10:00:00Z'),
        checkIn: new Date('2026-01-01T11:00:00Z'),
        copy: { gameId: 1 },
        players: [{ attendeeId: 7 }],
      },
    ] as any);
  };

  beforeEach(() => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    service = new DrawService();
    mockCtx.prisma.$transaction.mockImplementation((cb: any) =>
      cb(mockCtx.prisma),
    );
    mockCtx.prisma.draw.create.mockResolvedValue({ id: 5 } as any);
    mockCollection();
  });

  it('saves provisional wins without awarding the copies', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
    mockEntries();

    const draw = await service.draw(scope, {}, 9, ctx);

    expect(mockCtx.prisma.draw.create.mock.calls[0][0].data).toMatchObject({
      ...scope,
      drawnById: 9,
      wins: {
        createMany: {
          data: [{ copyId: 10, attendeeId: 7, checkOutId: 100 }],
        },
      },
    });
    expect(draw.unawardedCopies.map((copy) => copy.id)).toEqual([20]);
    expect(mockCtx.prisma.$executeRaw).not.toHaveBeenCalled();
  });

  it('leaves out plays outside the duration limits', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
    mockEntries();

    await expect(
      service.draw(scope, { minDuration: 61 }, 9, ctx),
    ).rejects.toThrow('nothing to draw');
  });

  it('draws door prizes from badges, even while Play & Win is open', async () => {
    mockCollection({ convention: { playAndWinOpen: true } });
    mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
    mockEntries();
    mockCtx.prisma.attendee.findMany.mockResolvedValue([
      { id: 7 },
      { id: 8 },
    ] as any);

    await service.draw(scope, { type: 'DOOR_PRIZES' }, 9, ctx);

    const { data } = mockCtx.prisma.draw.create.mock.calls[0][0] as any;
    expect(data).toMatchObject({
      type: 'DOOR_PRIZES',
      geekGuidesOnly: false,
      onePerConvention: false,
    });
    expect(data.wins.createMany.data).toHaveLength(2);
    expect(mockCtx.prisma.checkOut.findMany).not.toHaveBeenCalled();
    // Only badges that are checked in.
    expect(
      mockCtx.prisma.attendee.findMany.mock.calls[0][0]?.where,
    ).toMatchObject({ eligibleForPrizes: true, checkedIn: true });
    expect(
      mockCtx.prisma.attendee.findMany.mock.calls[0][0]?.where,
    ).not.toHaveProperty('user');
    expect(
      mockCtx.prisma.attendee.findMany.mock.calls[0][0]?.where,
    ).not.toHaveProperty('drawWins');
  });

  it('can leave out winners of other door prizes at the convention', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
    mockEntries();
    mockCtx.prisma.draw.findMany.mockResolvedValue([]);
    mockCtx.prisma.attendee.findMany.mockResolvedValue([{ id: 7 }] as any);

    await service.draw(
      scope,
      { type: 'DOOR_PRIZES', onePerConvention: true },
      9,
      ctx,
    );

    expect(
      mockCtx.prisma.attendee.findMany.mock.calls[0][0]?.where?.drawWins,
    ).toEqual({
      none: {
        draw: {
          conventionId: 1,
          collectionId: { not: 2 },
          type: 'DOOR_PRIZES',
          voidedAt: null,
        },
      },
    });
    expect(mockCtx.prisma.draw.create.mock.calls[0][0].data).toMatchObject({
      onePerConvention: true,
    });
  });

  it('waits for other door prizes to be certified when limited to one per convention', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
    mockEntries();
    mockCtx.prisma.draw.findMany.mockResolvedValue([
      { collection: { name: 'Raffle' } },
    ] as any);

    await expect(
      service.draw(
        scope,
        { type: 'DOOR_PRIZES', onePerConvention: true },
        9,
        ctx,
      ),
    ).rejects.toThrow('certify the door prizes for Raffle first');
    expect(mockCtx.prisma.draw.create).not.toHaveBeenCalled();
    expect(mockCtx.prisma.draw.findMany.mock.calls[0][0]?.where).toEqual({
      conventionId: 1,
      collectionId: { not: 2 },
      type: 'DOOR_PRIZES',
      voidedAt: null,
      certifiedAt: null,
    });
  });

  it.each([
    [{ type: 'DOOR_PRIZES', minDuration: 5 }, 'no duration limits'],
    [{ geekGuidesOnly: true }, 'door prizes only'],
    [{ onePerConvention: true }, 'door prizes only'],
  ] as const)('rejects the options %j', async (options, message) => {
    await expect(service.draw(scope, options, 9, ctx)).rejects.toThrow(message);
  });

  it('rejects limits that are the wrong way round', async () => {
    await expect(
      service.draw(scope, { minDuration: 2, maxDuration: 1 }, 9, ctx),
    ).rejects.toThrow('minDuration');
  });

  it.each([
    ['archived', { collection: { archived: true } }, 'archived'],
    ['not winnable', { collection: { allowWinning: false } }, 'not enabled'],
    ['still open', { convention: { playAndWinOpen: true } }, 'close Play'],
    ['in another org', { collection: { organizationId: 3 } }, 'not found'],
  ])('refuses to draw a collection that is %s', async (_, state, message) => {
    mockCollection(state);

    await expect(service.draw(scope, {}, 9, ctx)).rejects.toThrow(message);
    expect(mockCtx.prisma.draw.create).not.toHaveBeenCalled();
  });

  it('refuses a second draw unless it is a redraw', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue({
      id: 4,
      conventionId: 1,
      certifiedAt: null,
    } as any);

    await expect(service.draw(scope, {}, 9, ctx)).rejects.toThrow(
      'already been drawn',
    );
  });

  it('voids the replaced draw on a redraw', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue({
      id: 4,
      conventionId: 1,
      certifiedAt: null,
    } as any);
    mockEntries();

    await service.redraw(scope, { drawId: 4, reason: 'why' }, {}, 9, ctx);

    expect(mockCtx.prisma.draw.update).toHaveBeenCalledWith({
      where: { id: 4 },
      data: { voidedAt: expect.any(Date), voidReason: 'why' },
    });
    expect(mockCtx.prisma.draw.create).toHaveBeenCalledTimes(1);
  });

  it('refuses to draw, redraw or certify once certified', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue({
      id: 4,
      conventionId: 1,
      certifiedAt: new Date(),
    } as any);

    for (const attempt of [
      service.draw(scope, {}, 9, ctx),
      service.redraw(scope, { drawId: 4, reason: 'why' }, {}, 9, ctx),
      service.certify(scope, 4, 9, ctx),
    ]) {
      await expect(attempt).rejects.toThrow('is certified');
    }
    expect(mockCtx.prisma.draw.create).not.toHaveBeenCalled();
    expect(mockCtx.prisma.draw.update).not.toHaveBeenCalled();
  });

  it('refuses to certify when a win is no longer valid', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue({
      id: 4,
      conventionId: 1,
      certifiedAt: null,
    } as any);
    mockCtx.prisma.drawWin.count.mockResolvedValue(3);
    mockCtx.prisma.$executeRaw.mockResolvedValue(2);

    await expect(service.certify(scope, 4, 9, ctx)).rejects.toThrow(
      '1 of 3 wins',
    );
    expect(mockCtx.prisma.draw.update).not.toHaveBeenCalled();
  });
});
