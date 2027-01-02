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

  it.each([
    ['DOOR_PRIZES', 'PLAY_AND_WIN', 'only be drawn for door prizes'],
    ['PLAY_AND_WIN', 'DOOR_PRIZES', 'only be drawn for Play and Win'],
  ] as const)(
    'refuses to draw or certify anything but the %s a collection is for',
    async (prizeType, type, message) => {
      mockCollection({ collection: { prizeType } });
      mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
      await expect(service.draw(scope, { type }, 9, ctx)).rejects.toThrow(
        message,
      );

      mockCtx.prisma.draw.findFirst.mockResolvedValue({
        id: 5,
        type,
        conventionId: 1,
      } as any);
      await expect(service.certify(scope, 5, 9, ctx)).rejects.toThrow(message);
      expect(mockCtx.prisma.draw.create).not.toHaveBeenCalled();
      expect(mockCtx.prisma.$executeRaw).not.toHaveBeenCalled();
    },
  );

  it('leaves out plays outside the duration limits', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue(null);
    mockEntries();

    await expect(
      service.draw(scope, { minDuration: 61 }, 9, ctx),
    ).rejects.toThrow('nothing to draw');
  });

  it('draws door prizes from badges, even while Play and Win is open', async () => {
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

  it('certifies a draw once every win has been awarded', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue({
      id: 4,
      conventionId: 1,
      type: 'PLAY_AND_WIN',
      certifiedAt: null,
    } as any);
    mockCtx.prisma.drawWin.count.mockResolvedValue(3);
    mockCtx.prisma.$executeRaw.mockResolvedValue(3);
    mockCtx.prisma.draw.update.mockResolvedValue({ id: 4 } as any);

    await expect(service.certify(scope, 4, 9, ctx)).resolves.toEqual({ id: 4 });

    expect(mockCtx.prisma.draw.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 4 },
        data: { certifiedAt: expect.any(Date), certifiedById: 9 },
      }),
    );
  });

  it.each([
    ['there is no draw', null],
    ['it has been redrawn', { id: 5, conventionId: 1, certifiedAt: null }],
  ])('refuses to certify or redraw when %s', async (_, active) => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue(active as any);

    await expect(service.certify(scope, 4, 9, ctx)).rejects.toThrow(
      'no such draw',
    );
    await expect(
      service.redraw(scope, { drawId: 4, reason: 'why' }, {}, 9, ctx),
    ).rejects.toThrow('no such draw');
    expect(mockCtx.prisma.$executeRaw).not.toHaveBeenCalled();
    expect(mockCtx.prisma.draw.update).not.toHaveBeenCalled();
    expect(mockCtx.prisma.draw.create).not.toHaveBeenCalled();
  });

  it('refuses to touch a draw made at another convention', async () => {
    mockCtx.prisma.draw.findFirst.mockResolvedValue({
      id: 4,
      conventionId: 3,
      certifiedAt: null,
    } as any);

    await expect(service.certify(scope, 4, 9, ctx)).rejects.toThrow(
      'at another convention',
    );
    expect(mockCtx.prisma.$executeRaw).not.toHaveBeenCalled();
  });

  describe('summary', () => {
    const play = (
      id: number,
      gameId: number,
      attendeeIds: number[],
      checkIn: Date | null = new Date('2026-01-01T11:00:00Z'),
    ) => ({
      id,
      checkOut: new Date('2026-01-01T10:00:00Z'),
      checkIn,
      copy: { gameId },
      players: attendeeIds.map((attendeeId) => ({ attendeeId })),
    });

    /** Two copies of B and one of A, with badge 9 having already won. */
    const mockCopies = () =>
      mockCtx.prisma.copy.findMany
        .mockResolvedValueOnce([
          { id: 10, gameId: 2, game: { id: 2, name: 'B' } },
          { id: 11, gameId: 2, game: { id: 2, name: 'B' } },
          { id: 20, gameId: 1, game: { id: 1, name: 'A' } },
        ] as any)
        .mockResolvedValueOnce([{ winnerId: 9 }] as any);

    it('counts the copies, plays and eligible players of each game', async () => {
      mockCopies();
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([
        play(1, 1, [7, 8]),
        play(2, 1, [7]),
        play(3, 2, [7, 9]),
        // None of these count: only a past winner, no copies to win, still out.
        play(4, 2, [9]),
        play(5, 3, [8]),
        play(6, 2, [8], null),
      ] as any);

      await expect(service.summary(scope, {}, ctx)).resolves.toEqual({
        allowWinning: true,
        playAndWinOpen: false,
        copies: 3,
        plays: 3,
        eligiblePlayers: 2,
        games: [
          {
            gameId: 1,
            name: 'A',
            copies: 1,
            plays: 2,
            eligiblePlayers: 2,
            tooFewPlayers: false,
          },
          {
            gameId: 2,
            name: 'B',
            copies: 2,
            plays: 1,
            eligiblePlayers: 1,
            tooFewPlayers: true,
          },
        ],
        uncertifiedDoorPrizes: [],
      });
    });

    it('lists games nobody has played', async () => {
      mockCopies();
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);

      const summary = await service.summary(scope, {}, ctx);

      expect(summary).toMatchObject({
        plays: 0,
        eligiblePlayers: 0,
        games: [
          { name: 'A', eligiblePlayers: 0, tooFewPlayers: true },
          { name: 'B', eligiblePlayers: 0, tooFewPlayers: true },
        ],
      });
    });

    it('applies the duration limits', async () => {
      mockCopies();
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([
        play(1, 1, [7]),
      ] as any);

      await expect(
        service.summary(scope, { maxDuration: 59 }, ctx),
      ).resolves.toMatchObject({ plays: 0, eligiblePlayers: 0 });
    });

    it('counts badges for door prizes, and names uncertified ones', async () => {
      mockCopies();
      mockCtx.prisma.attendee.findMany.mockResolvedValue([
        { id: 7 },
        { id: 8 },
        { id: 9 },
      ] as any);
      mockCtx.prisma.draw.findMany.mockResolvedValue([
        { collection: { name: 'Raffle' } },
      ] as any);

      await expect(
        service.summary(scope, { type: 'DOOR_PRIZES' }, ctx),
      ).resolves.toEqual({
        allowWinning: true,
        playAndWinOpen: false,
        copies: 3,
        plays: 0,
        eligiblePlayers: 2,
        games: [],
        uncertifiedDoorPrizes: ['Raffle'],
      });
      expect(mockCtx.prisma.checkOut.findMany).not.toHaveBeenCalled();
    });

    it('rejects options that make no sense together', async () => {
      await expect(
        service.summary(scope, { geekGuidesOnly: true }, ctx),
      ).rejects.toThrow('door prizes only');
    });
  });

  describe('draws', () => {
    it("lists the collection's draws at the convention, newest first", async () => {
      const draws = [{ id: 5 }, { id: 4 }];
      mockCtx.prisma.draw.findMany.mockResolvedValue(draws as any);

      await expect(service.draws(scope, ctx)).resolves.toBe(draws);
      expect(mockCtx.prisma.draw.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: scope, orderBy: { id: 'desc' } }),
      );
    });

    it('rejects a collection from another organization', async () => {
      mockCollection({ collection: { organizationId: 3 } });

      await expect(service.draws(scope, ctx)).rejects.toThrow('not found');
      expect(mockCtx.prisma.draw.findMany).not.toHaveBeenCalled();
    });
  });
});
