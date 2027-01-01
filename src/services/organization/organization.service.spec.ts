import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';
import { OrganizationService } from './organization.service';
import { PrismaService } from '../prisma/prisma.service';
import { Context, MockContext, createMockContext } from '../prisma/context';

describe('OrganizationService', () => {
  let service: OrganizationService;
  let mockCtx: MockContext;
  let ctx: Context;

  beforeEach(async () => {
    mockCtx = createMockContext();
    ctx = mockCtx as unknown as Context;
    const module: TestingModule = await Test.createTestingModule({
      providers: [OrganizationService, PrismaService],
    }).compile();

    service = module.get<OrganizationService>(OrganizationService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('organization', () => {
    it('should create an organization', async () => {
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        name: 'Geekway to the Testing',
        ownerId: 1,
        enableBggSupport: false,
      });

      const org = await service.organization(
        {
          id: 1,
        },
        ctx,
      );

      expect(org?.id).toBe(1);
    });
  });

  describe('organizationWithUser', () => {
    it("returns an organization with only the user's row", async () => {
      const organization = {
        id: 1,
        name: 'Geekway to the Testing',
        ownerId: 1,
        enableBggSupport: false,
        users: [
          {
            id: 1,
            name: 'Test User',
          },
        ],
      };

      mockCtx.prisma.organization.findUnique.mockResolvedValue(organization);

      const org = await service.organizationWithUser(
        {
          id: 1,
        },
        7,
        ctx,
      );

      // Never everyone's rows: this runs on every guarded request.
      expect(mockCtx.prisma.organization.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        select: expect.objectContaining({ users: { where: { userId: 7 } } }),
      });

      expect(org?.users.length).toBe(1);
    });
  });

  describe('organizationWithCollections', () => {
    it('should get an organization with collections', async () => {
      const organization = {
        id: 1,
        name: 'Geekway to the Testing',
        ownerId: 1,
        enableBggSupport: false,
        collections: [
          {
            id: 1,
            name: 'Test Collection',
          },
        ],
      };

      mockCtx.prisma.organization.findUnique.mockResolvedValue(organization);

      const org = await service.organizationWithCollections(
        {
          id: 1,
        },
        ctx,
      );

      expect(org?.collections.length).toBe(1);
    });
  });

  describe('allOrganizations', () => {
    it('should return every organization', async () => {
      mockCtx.prisma.organization.findMany.mockResolvedValue([
        { id: 1, name: 'A', ownerId: 1, enableBggSupport: false },
        { id: 2, name: 'B', ownerId: 2, enableBggSupport: false },
      ]);

      const orgs = await service.allOrganizations(ctx);

      expect(orgs?.length).toBe(2);
    });
  });

  describe('organizationByOwner', () => {
    it('should return organizations owned by the user', async () => {
      mockCtx.prisma.organization.findMany.mockResolvedValue([
        { id: 1, name: 'A', ownerId: 7, enableBggSupport: false },
      ]);

      const orgs = await service.organizationByOwner(7, ctx);

      expect(orgs.length).toBe(1);
      expect(mockCtx.prisma.organization.findMany).toHaveBeenCalledWith({
        where: { ownerId: 7 },
      });
    });
  });

  describe('createOrganization', () => {
    it('should create an organization with the given name and owner', async () => {
      mockCtx.prisma.organization.create.mockResolvedValue({
        id: 1,
        name: 'New Org',
        ownerId: 3,
        enableBggSupport: false,
      });

      const org = await service.createOrganization('New Org', 3, ctx);

      expect(org.id).toBe(1);
      expect(mockCtx.prisma.organization.create).toHaveBeenCalledWith({
        data: { name: 'New Org', ownerId: 3 },
      });
    });

    it('should say so when the name is taken', async () => {
      mockCtx.prisma.organization.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        service.createOrganization('Geekway', 3, ctx),
      ).rejects.toEqual(
        new ConflictException(
          'An organization named "Geekway" already exists.',
        ),
      );
    });

    it('should pass other database errors on', async () => {
      const error = new Prisma.PrismaClientKnownRequestError('no owner', {
        code: 'P2003',
        clientVersion: 'test',
      });
      mockCtx.prisma.organization.create.mockRejectedValue(error);

      await expect(service.createOrganization('Geekway', 3, ctx)).rejects.toBe(
        error,
      );
    });
  });

  describe('when the database fails', () => {
    it.each<[string, () => Promise<unknown>]>([
      ['organization', () => service.organization({ id: 1 }, ctx)],
      ['allOrganizations', () => service.allOrganizations(ctx)],
      [
        'organizationWithUser',
        () => service.organizationWithUser({ id: 1 }, 7, ctx),
      ],
      ['organizationByOwner', () => service.organizationByOwner(1, ctx)],
      [
        'organizationWithCollections',
        () => service.organizationWithCollections({ id: 1 }, ctx),
      ],
      ['createOrganization', () => service.createOrganization('Org', 1, ctx)],
    ])('%s passes the error on', async (_, call) => {
      const error = new Error('db error');
      mockCtx.prisma.organization.findUnique.mockRejectedValue(error);
      mockCtx.prisma.organization.findMany.mockRejectedValue(error);
      mockCtx.prisma.organization.create.mockRejectedValue(error);

      await expect(call()).rejects.toBe(error);
    });
  });
});
