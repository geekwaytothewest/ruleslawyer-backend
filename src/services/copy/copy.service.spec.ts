import { Test, TestingModule } from '@nestjs/testing';
import { CopyService } from './copy.service';
import { Context, MockContext, createMockContext } from '../prisma/context';

describe('CopyService', () => {
  let service: CopyService;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      providers: [CopyService],
    }).compile();

    service = module.get<CopyService>(CopyService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('copy', () => {
    it('should get a copy', async () => {
      mockCtx.prisma.copy.findUnique.mockResolvedValue({
        id: 1,
        gameId: 1,
        dateAdded: new Date(),
        barcode: '*00001*',
        barcodeLabel: '1',
        winnable: false,
        winnerId: null,
        coverArtOverride: Buffer.from(''),
        bggVersionOverride: null,
        dateRetired: null,
        collectionId: 1,
        organizationId: 1,
        comments: null,
      });

      const copy = await service.copy({ id: 1 }, ctx);

      expect(copy?.id).toBe(1);
    });
  });

  describe('createCopy', () => {
    it('should create a copy', async () => {
      mockCtx.prisma.copy.upsert.mockResolvedValue({
        id: 1,
        gameId: 1,
        dateAdded: new Date(),
        barcode: '*00001*',
        barcodeLabel: '1',
        winnable: false,
        winnerId: null,
        coverArtOverride: Buffer.from(''),
        bggVersionOverride: null,
        dateRetired: null,
        collectionId: 1,
        organizationId: 1,
        comments: null,
      });

      const copy = await service.createCopy(
        {
          game: {
            connect: {
              id: 1,
            },
          },
          dateAdded: new Date(),
          barcode: '*00001*',
          barcodeLabel: '1',
          winnable: false,
          winner: undefined,
          coverArtOverride: Buffer.from(''),
          bggVersionOverride: null,
          dateRetired: null,
          organization: {
            connect: {
              id: 1,
            },
          },
          collection: {
            connect: {
              id: 1,
            },
          },
        },
        ctx,
      );

      expect(copy?.id).toBe(1);
    });
  });

  describe('updateCopy', () => {
    it('should update a copy', async () => {
      mockCtx.prisma.copy.update.mockResolvedValue({
        id: 1,
        gameId: 1,
        dateAdded: new Date(),
        barcode: '*00002*',
        barcodeLabel: '2',
        winnable: true,
        winnerId: null,
        coverArtOverride: Buffer.from(''),
        bggVersionOverride: null,
        dateRetired: null,
        collectionId: 1,
        organizationId: 1,
        comments: null,
      });

      const copy = await service.updateCopy(
        {
          where: {
            id: 1,
          },
          data: {
            dateAdded: new Date(),
            barcode: '*00002*',
            barcodeLabel: '2',
            winnable: true,
            coverArtOverride: Buffer.from(''),
            bggVersionOverride: null,
            dateRetired: null,
          },
        },
        ctx,
      );

      expect(copy.barcodeLabel).toBe('2');
    });
  });

  describe('copyWithCollection', () => {
    it('should return a copy with a collection', async () => {
      const query = {
        id: 1,
        gameId: 1,
        dateAdded: new Date(),
        dateRetired: null,
        barcode: '*00001*',
        barcodeLabel: '1',
        winnable: false,
        winnerId: null,
        coverArtOverride: Buffer.from(''),
        bggVersionOverride: null,
        collectionId: 1,
        comments: null,
        collection: {
          id: 1,
          name: 'Geekway Library',
        },
        organizationId: 1,
      };
      mockCtx.prisma.copy.findUnique.mockResolvedValue(query);

      const copy = await service.copyWithCollection({ id: 1 }, ctx);

      expect(copy?.collection.id).toBe(1);
    });
  });

  describe('copyWithCheckOutsGameAndCollection', () => {
    it('should return a copy with checkouts, a game, and collection', async () => {
      const query = {
        id: 1,
        gameId: 1,
        dateAdded: new Date(),
        dateRetired: null,
        barcode: '*00001*',
        barcodeLabel: '1',
        winnable: false,
        winnerId: null,
        coverArtOverride: Buffer.from(''),
        bggVersionOverride: null,
        collectionId: 1,
        comments: null,
        collection: {
          id: 1,
          name: 'Geekway Library',
        },
        game: {
          id: 1,
          name: 'Test Game',
        },
        checkOuts: [
          {
            id: 1,
          },
        ],
        organizationId: 1,
      };
      mockCtx.prisma.copy.findUnique.mockResolvedValue(query);

      const copy = await service.copyWithCheckOutsGameAndCollection(
        { id: 1 },
        ctx,
      );

      expect(copy?.checkOuts.length).toBe(1);
    });
  });

  describe('searchCopies', () => {
    it('should return so many copies', async () => {
      const query = [
        {
          id: 1,
          gameId: 1,
          dateAdded: new Date(),
          dateRetired: null,
          barcode: '*00001*',
          barcodeLabel: '1',
          winnable: false,
          winnerId: null,
          coverArtOverride: Buffer.from(''),
          bggVersionOverride: null,
          collectionId: 1,
          comments: null,
          collection: {
            id: 1,
            name: 'Geekway Library',
          },
          game: {
            id: 1,
            name: 'Test Game',
          },
          checkOuts: [
            {
              id: 1,
            },
          ],
          organizationId: 1,
        },
      ];
      mockCtx.prisma.copy.findMany.mockResolvedValue(query);

      const copies = await service.searchCopies({ winnable: false }, ctx);

      expect(copies.length).toBe(1);
    });

    // Regression: these results reach any org member (and attendees via
    // GET /game/:id/copies). A full attendee row holds the badge-claim code,
    // and full checkout history would let attendees count plays per game.
    it('loads only the latest checkout, without its borrower', async () => {
      mockCtx.prisma.copy.findMany.mockResolvedValue([]);

      await service.searchCopies({ winnable: false }, ctx);

      const args = mockCtx.prisma.copy.findMany.mock.calls[0][0] as any;
      expect(args.include.checkOuts).toEqual({
        orderBy: { checkOut: 'desc' },
        take: 1,
      });
    });
  });

  describe('searchCopiesWithBorrowers', () => {
    it('loads only the borrower id, badge name and badge number', async () => {
      mockCtx.prisma.copy.findMany.mockResolvedValue([]);

      await service.searchCopiesWithBorrowers({ winnable: false }, ctx);

      const args = mockCtx.prisma.copy.findMany.mock.calls[0][0] as any;
      expect(args.include.checkOuts).toEqual({
        include: {
          attendee: {
            select: { id: true, badgeName: true, badgeNumber: true },
          },
        },
      });
    });
  });

  describe('copyWithCheckouts', () => {
    it('should return a copy including its checkouts ordered by checkout date, and its collection', async () => {
      mockCtx.prisma.copy.findUnique.mockResolvedValue({
        id: 1,
        checkOuts: [{ id: 1 }],
        collection: { id: 2, allowWinning: true },
      } as any);

      const copy = await service.copyWithCheckouts({ id: 1 }, ctx);

      expect(copy?.checkOuts.length).toBe(1);
      expect(copy?.collection.allowWinning).toBe(true);
      // The collection tells a checkout whether it counts toward Play and Win.
      expect(mockCtx.prisma.copy.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        include: {
          checkOuts: { orderBy: { checkOut: 'desc' } },
          collection: true,
        },
      });
    });
  });

  describe('deleteCopy', () => {
    it('should delete a copy by id', async () => {
      mockCtx.prisma.copy.delete.mockResolvedValue({ id: 1 } as any);

      const result = await service.deleteCopy(1, ctx);

      expect(result.id).toBe(1);
      expect(mockCtx.prisma.copy.delete).toHaveBeenCalledWith({
        where: { id: 1 },
      });
    });
  });

  // Each query method wraps a synchronous prisma call in try/catch and rejects
  // on failure. A synchronous throw (not a rejected promise) is what reaches the
  // catch, since the prisma call is returned without being awaited.
  describe('error handling', () => {
    const boom = () => {
      throw new Error('db error');
    };

    it('copy rejects when the query throws', async () => {
      mockCtx.prisma.copy.findUnique.mockImplementation(boom as any);
      await expect(service.copy({ id: 1 }, ctx)).rejects.toThrow('db error');
    });

    it('copyWithCollection rejects when the query throws', async () => {
      mockCtx.prisma.copy.findUnique.mockImplementation(boom as any);
      await expect(service.copyWithCollection({ id: 1 }, ctx)).rejects.toThrow(
        'db error',
      );
    });

    it('copyWithCheckouts rejects when the query throws', async () => {
      mockCtx.prisma.copy.findUnique.mockImplementation(boom as any);
      await expect(service.copyWithCheckouts({ id: 1 }, ctx)).rejects.toThrow(
        'db error',
      );
    });

    it('copyWithCheckOutsGameAndCollection rejects when the query throws', async () => {
      mockCtx.prisma.copy.findUnique.mockImplementation(boom as any);
      await expect(
        service.copyWithCheckOutsGameAndCollection({ id: 1 }, ctx),
      ).rejects.toThrow('db error');
    });

    it('createCopy rejects when the upsert throws', async () => {
      mockCtx.prisma.copy.upsert.mockImplementation(boom as any);
      await expect(
        service.createCopy(
          {
            game: { connect: { id: 1 } },
            barcodeLabel: '1',
            organization: { connect: { id: 1 } },
          } as any,
          ctx,
        ),
      ).rejects.toThrow('db error');
    });

    it('updateCopy rejects when the update throws', async () => {
      mockCtx.prisma.copy.update.mockImplementation(boom as any);
      await expect(
        service.updateCopy({ where: { id: 1 }, data: {} }, ctx),
      ).rejects.toThrow('db error');
    });

    it('searchCopies rejects when the query throws', async () => {
      mockCtx.prisma.copy.findMany.mockImplementation(boom as any);
      await expect(
        service.searchCopies({ winnable: false }, ctx),
      ).rejects.toThrow('db error');
    });

    it('searchCopiesWithBorrowers rejects when the query throws', async () => {
      mockCtx.prisma.copy.findMany.mockImplementation(boom as any);
      await expect(
        service.searchCopiesWithBorrowers({ winnable: false }, ctx),
      ).rejects.toThrow('db error');
    });
  });

  describe('getCoverArtOverride', () => {
    it('selects only coverArtOverride and returns it as a Buffer', async () => {
      const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
      mockCtx.prisma.copy.findUnique.mockResolvedValue({
        coverArtOverride: bytes,
        bggVersionOverride: null,
      } as any);

      const result = await service.getCoverArtOverride(1, ctx);

      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result).toEqual(bytes);
      // The explicit select is what overrides PrismaService's global omit.
      expect(mockCtx.prisma.copy.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        select: { coverArtOverride: true },
      });
    });

    it('returns null when the copy has no override', async () => {
      mockCtx.prisma.copy.findUnique.mockResolvedValue({
        coverArtOverride: null,
        bggVersionOverride: null,
      } as any);

      expect(await service.getCoverArtOverride(1, ctx)).toBeNull();
    });

    it('returns null when the copy does not exist', async () => {
      mockCtx.prisma.copy.findUnique.mockResolvedValue(null as any);

      expect(await service.getCoverArtOverride(999, ctx)).toBeNull();
    });
  });
});
