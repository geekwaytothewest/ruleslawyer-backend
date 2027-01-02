import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CollectionController } from './collection.controller';
import { UpdateCollectionDto } from './dto/update-collection.dto';
import { CollectionService } from '../../services/collection/collection.service';
import {
  Context,
  MockContext,
  createMockContext,
} from '../../services/prisma/context';
import { ConventionModule } from '../../modules/convention/convention.module';

describe('CollectionController', () => {
  let controller: CollectionController;
  let collectionService: CollectionService;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      imports: [ConventionModule],
    }).compile();

    controller = module.get<CollectionController>(CollectionController);
    collectionService = module.get<CollectionService>(CollectionService);
    controller.ctx = ctx;
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('collection', () => {
    it('returns the collection when found', async () => {
      jest
        .spyOn(collectionService, 'collection')
        .mockResolvedValue({ id: 1 } as any);

      const result = await controller.collection(1);

      expect(result).toEqual({ id: 1 });
    });

    it('rejects with NotFoundException when missing', async () => {
      jest.spyOn(collectionService, 'collection').mockResolvedValue(null);

      await expect(controller.collection(1)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('propagates service errors', async () => {
      jest
        .spyOn(collectionService, 'collection')
        .mockRejectedValue(new Error('boom'));

      await expect(controller.collection(1)).rejects.toThrow('boom');
    });
  });

  describe('collectionCopiesByGames', () => {
    it('returns the copies-by-games result', async () => {
      jest
        .spyOn(collectionService, 'collectionCopiesByGames')
        .mockResolvedValue({ id: 1, games: [] } as any);

      const result = await controller.collectionCopiesByGames(1, 10, '', 2);

      expect(result).toEqual({ id: 1, games: [] });
      expect(collectionService.collectionCopiesByGames).toHaveBeenCalledWith(
        1,
        10,
        '',
        ctx,
        2,
        false,
      );
    });

    it('passes on a request for fresh data', async () => {
      const spy = jest
        .spyOn(collectionService, 'collectionCopiesByGames')
        .mockResolvedValue({ id: 1, games: [] } as any);

      await controller.collectionCopiesByGames(1, 10, '', 2, 'true');

      expect(spy).toHaveBeenCalledWith(1, 10, '', ctx, 2, true);
    });
  });

  describe('UpdateCollectionDto validation', () => {
    it.each([
      ['PLAY_AND_WIN', true],
      ['DOOR_PRIZES', true],
      [null, true],
      [undefined, true],
      ['RAFFLE', false],
      ['', false],
    ])('takes %p as a prize type: %p', async (prizeType, valid) => {
      const dto = plainToInstance(UpdateCollectionDto, {
        name: 'My Collection',
        allowWinning: true,
        prizeType,
      });

      const errors = await validate(dto);

      expect(errors.map((e) => e.property)).toEqual(valid ? [] : ['prizeType']);
    });

    it('fails validation when name is not set', async () => {
      const dto = plainToInstance(UpdateCollectionDto, { allowWinning: true });

      const errors = await validate(dto);

      expect(errors.map((e) => e.property)).toContain('name');
    });

    it('fails validation when allowWinning is not a boolean', async () => {
      const dto = plainToInstance(UpdateCollectionDto, {
        name: 'My Collection',
      });

      const errors = await validate(dto);

      expect(errors.map((e) => e.property)).toContain('allowWinning');
    });

    it('passes validation when both fields are present and well-typed', async () => {
      const dto = plainToInstance(UpdateCollectionDto, {
        name: 'My Collection',
        allowWinning: true,
      });

      const errors = await validate(dto);

      expect(errors).toHaveLength(0);
    });
  });

  describe('updateCollection', () => {
    it('updates the collection when the body is valid', async () => {
      const spy = jest
        .spyOn(collectionService, 'updateCollection')
        .mockResolvedValue({ id: 1 } as any);

      const result = await controller.updateCollection(1, {
        name: 'My Collection',
        allowWinning: true,
        prizeType: 'DOOR_PRIZES',
      } as any);

      expect(result).toEqual({ id: 1 });
      expect(spy).toHaveBeenCalledWith(
        1,
        'My Collection',
        true,
        ctx,
        'DOOR_PRIZES',
      );
    });
  });

  describe('deleteCollection', () => {
    it('rejects when the collection is not found', async () => {
      jest.spyOn(collectionService, 'collection').mockResolvedValue(null);

      await expect(controller.deleteCollection(1)).rejects.toThrow(
        'Collection not found',
      );
    });

    it('rejects when the collection still has copies', async () => {
      jest.spyOn(collectionService, 'collection').mockResolvedValue({
        id: 1,
        _count: { copies: 3, conventions: 0 },
      } as any);

      await expect(controller.deleteCollection(1)).rejects.toThrow(
        'Collection still has copies and cannot be deleted.',
      );
    });

    it('rejects when the collection still has conventions', async () => {
      jest.spyOn(collectionService, 'collection').mockResolvedValue({
        id: 1,
        _count: { copies: 0, conventions: 2 },
      } as any);

      await expect(controller.deleteCollection(1)).rejects.toThrow(
        'Collection still has conventions and cannot be deleted.',
      );
    });

    it('deletes when the collection is empty', async () => {
      jest.spyOn(collectionService, 'collection').mockResolvedValue({
        id: 1,
        _count: { copies: 0, conventions: 0 },
      } as any);
      const spy = jest
        .spyOn(collectionService, 'deleteCollection')
        .mockResolvedValue({ id: 1 } as any);

      const result = await controller.deleteCollection(1);

      expect(result).toEqual({ id: 1 });
      expect(spy).toHaveBeenCalledWith(1, ctx);
    });
  });

  describe('exportPlaysByCollectionId', () => {
    it('writes a header and escapes spreadsheet formulas', async () => {
      const out = new Date('2026-05-01T12:00:00.000Z');
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([
        {
          id: 1,
          checkOut: out,
          checkIn: null,
          copy: {
            game: { name: '@Game' },
            barcodeLabel: '1',
            collection: { name: 'Library' },
          },
          attendee: {
            badgeName: '=evil()',
            convention: { name: 'Geekway 2026' },
          },
        },
      ] as any);

      const result = await controller.exportPlaysByCollectionId(2);

      expect(result.collectionName).toBe('Library');
      expect(result.csvText).toBe(
        "Game,Barcode,Badge Name,Checked Out,Checked In,Convention\n'@Game,1,'=evil(),2026-05-01T12:00:00.000Z,,Geekway 2026\n",
      );
    });

    it.each([5, undefined])(
      'limits the plays to convention %s',
      async (conventionId) => {
        mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);

        await controller.exportPlaysByCollectionId(2, conventionId);

        expect(mockCtx.prisma.checkOut.findMany).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { copy: { collectionId: 2 }, attendee: { conventionId } },
          }),
        );
      },
    );

    it('exports only the header when there are no plays', async () => {
      mockCtx.prisma.checkOut.findMany.mockResolvedValue([]);
      jest
        .spyOn(collectionService, 'collection')
        .mockResolvedValue({ id: 2, name: 'Library' } as any);

      await expect(controller.exportPlaysByCollectionId(2, 5)).resolves.toEqual(
        {
          csvText:
            'Game,Barcode,Badge Name,Checked Out,Checked In,Convention\n',
          collectionName: 'Library',
        },
      );
    });
  });

  describe('importCopies', () => {
    it('rejects when the file is missing', async () => {
      const req = { file: () => null } as any;

      await expect(controller.importCopies(req, 1)).rejects.toThrow(
        'missing file',
      );
    });

    it('launches the upload in the background and returns "started"', async () => {
      const buffer = Buffer.from('Wingspan,A123\n');
      const req = {
        file: () => ({ toBuffer: () => buffer }),
      } as any;

      jest
        .spyOn(collectionService, 'collection')
        .mockResolvedValue({ id: 1, organizationId: 7 } as any);
      const uploadSpy = jest
        .spyOn(collectionService, 'uploadCopies')
        .mockResolvedValue({ status: 'started', message: 'go' } as any);

      const result = await controller.importCopies(req, 1);

      expect(result).toEqual({ status: 'started', message: 'go' });
      expect(uploadSpy).toHaveBeenCalledWith(7, 1, buffer, ctx);
    });
  });
});
