import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext } from '@nestjs/common';
import { createMock } from '@golevelup/ts-jest';
import { MockContext, createMockContext } from '../../services/prisma/context';
import { CollectionWriteGuard } from './collection-write.guard';
import { CollectionReadGuard } from './collection-read.guard';
import { CollectionModule } from '../../modules/collection/collection.module';

describe('CollectionGuard', () => {
  let readGuard: CollectionReadGuard;
  let writeGuard: CollectionWriteGuard;
  let mockCtx: MockContext;

  beforeEach(async () => {
    mockCtx = createMockContext();
    const module: TestingModule = await Test.createTestingModule({
      imports: [CollectionModule],
    }).compile();

    readGuard = module.get<CollectionReadGuard>(CollectionReadGuard);
    readGuard.ctx = mockCtx;

    writeGuard = module.get<CollectionWriteGuard>(CollectionWriteGuard);
    writeGuard.ctx = mockCtx;
  });

  it('should be defined', () => {
    expect(readGuard).toBeDefined();
    expect(writeGuard).toBeDefined();
  });

  it('should return false with no col id', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({}),
    });

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({}),
    });

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeFalsy();
  });

  it('should return false with no org id', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        params: { colId: 1 },
      }),
    });

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        params: { colId: 1 },
      }),
    });

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeFalsy();
  });

  it('should return false with org id mismatch', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1 },
        },
        params: {
          id: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 2,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1 },
        },
        params: {
          id: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 2,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeFalsy();
  });

  it('should return true with auth', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: true },
        },
        params: {
          id: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 1,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    const authed = await writeGuard.canActivate(context);

    expect(authed).toBeTruthy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: true },
        },
        params: {
          id: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org2 = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 1,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org2);

    const authed2 = await readGuard.canActivate(context2);

    expect(authed2).toBeTruthy();
  });

  it('should return true with auth on non org owner id', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 2,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeTruthy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org2 = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 2,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org2);

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeTruthy();
  });

  it('should return false with bad auth', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          orgId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 2,
          admin: false,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          orgId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org2 = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 2,
          admin: false,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org2);

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeFalsy();
  });

  it('should return true with org user auth', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          orgId: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 2,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeTruthy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          orgId: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org2 = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 1,
          userId: 2,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org2);

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeTruthy();
  });

  it('write guard returns false when the collection is archived', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: true } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      archived: true,
    } as any);

    const authed = await writeGuard.canActivate(context);

    expect(authed).toBeFalsy();
  });

  it('write guard returns false when the collection has no organizationId', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: null,
      archived: false,
    } as any);

    const authed = await writeGuard.canActivate(context);

    expect(authed).toBeFalsy();
  });

  it('write guard returns true when the user owns the organization', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      archived: false,
    } as any);
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 1,
      ownerId: 2,
      users: [],
    } as any);

    const authed = await writeGuard.canActivate(context);

    expect(authed).toBeTruthy();
  });

  it('write guard resolves the collection from params.id (not just colId)', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { id: 1 },
      }),
    });

    const collectionSpy =
      mockCtx.prisma.collection.findUnique.mockResolvedValue({
        id: 1,
        organizationId: 1,
        archived: false,
      } as any);
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 1,
      ownerId: 2,
      users: [],
    } as any);

    const authed = await writeGuard.canActivate(context);

    expect(authed).toBeTruthy();
    expect(collectionSpy).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 1 } }),
    );
  });

  it('read guard returns false when the collection has no organizationId', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: null,
      public: false,
    } as any);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();
  });

  it('read guard returns true for a public collection', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      public: true,
    } as any);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeTruthy();
  });

  it('read guard returns true when a collection convention matches the user', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      public: false,
      conventions: [{ conventionId: 10 }],
    } as any);
    // The user has access to convention 10, which the collection is part of.
    mockCtx.prisma.convention.findMany.mockResolvedValue([{ id: 10 }] as any);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeTruthy();
  });

  it('read guard returns true when the user owns the organization', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { colId: 1 },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      public: false,
      conventions: [],
    } as any);
    mockCtx.prisma.convention.findMany.mockResolvedValue([] as any);
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 1,
      ownerId: 2,
      users: [],
    } as any);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeTruthy();
  });

  it('should return false after everything else', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          orgId: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 3,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
          orgId: 1,
          colId: 1,
        },
      }),
    });

    mockCtx.prisma.collection.findUnique.mockResolvedValue({
      id: 1,
      organizationId: 1,
      name: 'Test Library',
      public: false,
      allowWinning: false,
      prizeType: null,
      archived: false,
    });

    const org2 = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [
        {
          id: 3,
          admin: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org2);

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeFalsy();
  });

  describe('collection id resolution and org binding', () => {
    const ctxFor = (user: any, params: any) =>
      createMock<ExecutionContext>({
        getArgByIndex: () => ({ user: { user }, params }),
      });

    it('write guard checks :colId, not the org in :id', async () => {
      // org/1/col/50: the caller administers org 1, but collection 50 is
      // org 2's. The guard must look at collection 50, not collection #1.
      mockCtx.prisma.collection.findUnique.mockImplementation((async (
        args: any,
      ) =>
        args.where.id === 1
          ? { id: 1, organizationId: 1, archived: false }
          : { id: 50, organizationId: 2, archived: false }) as any);
      mockCtx.prisma.organization.findUnique.mockImplementation((async (
        args: any,
      ) =>
        args.where.id === 1
          ? { id: 1, ownerId: 9, users: [{ userId: 2, admin: true }] }
          : { id: 2, ownerId: 9, users: [] }) as any);

      const authed = await writeGuard.canActivate(
        ctxFor({ id: 2 }, { id: '1', colId: '50' }),
      );

      expect(authed).toBe(false);
      expect(mockCtx.prisma.collection.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 50 } }),
      );
    });

    it('write guard resolves the legacy :collId param', async () => {
      mockCtx.prisma.collection.findUnique.mockResolvedValue({
        id: 7,
        organizationId: 1,
        archived: false,
      } as any);
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 9,
        users: [{ userId: 2, admin: true }],
      } as any);

      const authed = await writeGuard.canActivate(
        ctxFor({ id: 2 }, { orgId: '1', conId: '3', collId: '7' }),
      );

      expect(authed).toBe(true);
      expect(mockCtx.prisma.collection.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 7 } }),
      );
    });

    it.each([
      ['an admin of both orgs', { id: 2 }],
      ['a superAdmin', { id: 2, superAdmin: true }],
    ])(
      "write guard rejects another org's collection for %s",
      async (_, user) => {
        mockCtx.prisma.collection.findUnique.mockResolvedValue({
          id: 50,
          organizationId: 2,
          archived: false,
        } as any);
        // Admin of the collection's org too, so only the org binding denies.
        mockCtx.prisma.organization.findUnique.mockResolvedValue({
          id: 2,
          ownerId: 9,
          users: [{ userId: 2, admin: true }],
        } as any);

        const authed = await writeGuard.canActivate(
          ctxFor(user, { orgId: '1', colId: '50' }),
        );

        expect(authed).toBe(false);
      },
    );

    it('read guard checks :colId, not :id, and binds it to :orgId', async () => {
      mockCtx.prisma.collection.findUnique.mockResolvedValue({
        id: 50,
        organizationId: 2,
        public: true,
      } as any);

      // Public, so readable on its own…
      expect(
        await readGuard.canActivate(
          ctxFor({ id: 2 }, { id: '1', colId: '50' }),
        ),
      ).toBe(true);
      expect(mockCtx.prisma.collection.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 50 } }),
      );

      // …but not as a collection of org 1.
      expect(
        await readGuard.canActivate(
          ctxFor({ id: 2 }, { orgId: '1', colId: '50' }),
        ),
      ).toBe(false);
    });

    it.each(['abc', '1.5', ''])(
      'both guards deny a non-integer collection id (%p) without a lookup',
      async (colId) => {
        expect(
          await writeGuard.canActivate(
            ctxFor({ id: 2, superAdmin: false }, { colId }),
          ),
        ).toBe(false);
        expect(
          await readGuard.canActivate(
            ctxFor({ id: 2, superAdmin: false }, { colId }),
          ),
        ).toBe(false);
        expect(mockCtx.prisma.collection.findUnique).not.toHaveBeenCalled();
      },
    );
  });
});
