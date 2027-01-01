import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext } from '@nestjs/common';
import { createMock } from '@golevelup/ts-jest';
import { OrganizationWriteGuard } from './organization-write.guard';
import { OrganizationReadGuard } from './organization-read.guard';
import { OrganizationAdminGuard } from './organization-admin.guard';
import { MockContext, createMockContext } from '../../services/prisma/context';
import { OrganizationModule } from '../../modules/organization/organization.module';

describe('OrganizationGuard', () => {
  let readGuard: OrganizationReadGuard;
  let writeGuard: OrganizationWriteGuard;
  let adminGuard: OrganizationAdminGuard;
  let mockCtx: MockContext;

  beforeEach(async () => {
    mockCtx = createMockContext();
    const module: TestingModule = await Test.createTestingModule({
      imports: [OrganizationModule],
    }).compile();

    readGuard = module.get<OrganizationReadGuard>(OrganizationReadGuard);
    readGuard.ctx = mockCtx;

    writeGuard = module.get<OrganizationWriteGuard>(OrganizationWriteGuard);
    writeGuard.ctx = mockCtx;

    adminGuard = module.get<OrganizationAdminGuard>(OrganizationAdminGuard);
    adminGuard.ctx = mockCtx;
  });

  it('should be defined', () => {
    expect(readGuard).toBeDefined();
    expect(writeGuard).toBeDefined();
  });

  it('should return false with no org id', async () => {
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

  it('should return true with auth', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: true },
        },
        params: {
          id: 1,
        },
        body: {
          organizationId: 1,
        },
      }),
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

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeTruthy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: true },
        },
        params: {
          id: 1,
        },
        body: {
          organizationId: 1,
        },
      }),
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

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeTruthy();
  });

  it('should return true with auth as nonowner', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
        },
        body: {
          organizationId: 1,
        },
      }),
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
        },
        body: {
          organizationId: 1,
        },
      }),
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
        },
        body: {
          organizationId: 1,
        },
      }),
    });

    const authed = await readGuard.canActivate(context);

    expect(authed).toBeFalsy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: {
          id: 1,
        },
        body: {
          organizationId: 1,
        },
      }),
    });

    const authed2 = await writeGuard.canActivate(context2);

    expect(authed2).toBeFalsy();
  });

  it('read guard should return false with no user', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        params: { id: 1 },
      }),
    });

    expect(await readGuard.canActivate(context)).toBeFalsy();
  });

  it('read guard should fall back to params.orgId then body.organizationId', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: false },
        },
        params: {
          orgId: 1,
        },
      }),
    });

    const org = {
      id: 1,
      ownerId: 1,
      name: 'Geekway to the Test',
      enableBggSupport: false,
      users: [],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    expect(await readGuard.canActivate(context)).toBeTruthy();

    const context2 = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: false },
        },
        params: {},
        body: {
          organizationId: 1,
        },
      }),
    });

    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    expect(await readGuard.canActivate(context2)).toBeTruthy();
  });

  it('read guard should return true for a librarian', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 2, superAdmin: false },
        },
        params: { id: 1 },
      }),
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
          geekGuide: false,
          librarian: true,
        },
      ],
    };
    mockCtx.prisma.organization.findUnique.mockResolvedValue(org);

    expect(await readGuard.canActivate(context)).toBeTruthy();
  });

  it('read guard should return false with no org id at all', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: {
          user: { id: 1, superAdmin: false },
        },
        params: {},
      }),
    });

    expect(await readGuard.canActivate(context)).toBeFalsy();
  });

  it('read guard lets in read-only members, but not members with no role', async () => {
    const context = createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: { user: { id: 2, superAdmin: false } },
        params: { id: 1 },
      }),
    });
    const mockMember = (roles: object) =>
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 1,
        users: [{ id: 1, userId: 2, admin: false, librarian: false, ...roles }],
      } as never);

    mockMember({ readOnly: true });
    expect(await readGuard.canActivate(context)).toBe(true);

    mockMember({ readOnly: false });
    expect(await readGuard.canActivate(context)).toBe(false);
  });

  describe('write guard access', () => {
    const activate = (request: object) =>
      writeGuard.canActivate(
        createMock<ExecutionContext>({
          getArgByIndex: () => ({
            user: { user: { id: 2, superAdmin: false } },
            ...request,
          }),
        }),
      );

    const mockOrg = (org: object) =>
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 99,
        users: [],
        ...org,
      } as never);

    it('refuses a request with no user, without looking up the org', async () => {
      expect(await activate({ user: undefined, params: { id: 1 } })).toBe(
        false,
      );
      expect(mockCtx.prisma.organization.findUnique).not.toHaveBeenCalled();
    });

    it('refuses a request with no org id, without looking up the org', async () => {
      expect(await activate({ params: {}, body: {} })).toBe(false);
      expect(mockCtx.prisma.organization.findUnique).not.toHaveBeenCalled();
    });

    it('falls back to body.organizationId', async () => {
      mockOrg({ ownerId: 2 });

      expect(await activate({ params: {}, body: { organizationId: 3 } })).toBe(
        true,
      );
      expect(mockCtx.prisma.organization.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 3 } }),
      );
    });

    it('refuses members who are not admins', async () => {
      mockOrg({
        users: [
          { id: 1, userId: 2, admin: false, librarian: true, geekGuide: true },
          { id: 2, userId: 3, admin: true },
        ],
      });

      expect(await activate({ params: { id: 1 } })).toBe(false);
    });
  });

  // All three guards resolve the org id from the same fallback chain:
  // params.id -> params.orgId -> body.organizationId. These cases supply
  // conflicting values across sources and assert the lookup used the
  // higher-priority one, so a reordered/overwriting fallback would fail.
  describe.each(['read', 'write', 'admin'] as const)(
    '%s guard id source precedence',
    (which) => {
      const guardFor = () =>
        ({ read: readGuard, write: writeGuard, admin: adminGuard })[which];

      // A non-superAdmin owner so the guard actually resolves an org id
      // instead of short-circuiting on superAdmin.
      const owner = { user: { id: 1, superAdmin: false } };
      const org = { id: 1, ownerId: 1, name: 'Geekway to the Test', users: [] };

      it('prefers params.id over params.orgId and body.organizationId', async () => {
        const context = createMock<ExecutionContext>({
          getArgByIndex: () => ({
            user: owner,
            params: { id: 1, orgId: 2 },
            body: { organizationId: 3 },
          }),
        });
        mockCtx.prisma.organization.findUnique.mockResolvedValue(org as never);

        expect(await guardFor().canActivate(context)).toBeTruthy();
        expect(mockCtx.prisma.organization.findUnique).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 1 } }),
        );
      });

      it('prefers params.orgId over body.organizationId when params.id is absent', async () => {
        const context = createMock<ExecutionContext>({
          getArgByIndex: () => ({
            user: owner,
            params: { orgId: 2 },
            body: { organizationId: 3 },
          }),
        });
        mockCtx.prisma.organization.findUnique.mockResolvedValue(org as never);

        expect(await guardFor().canActivate(context)).toBeTruthy();
        expect(mockCtx.prisma.organization.findUnique).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: 2 } }),
        );
      });
    },
  );

  describe('admin guard access', () => {
    it('returns false with no user', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({ params: { id: 1 } }),
      });
      expect(await adminGuard.canActivate(context)).toBeFalsy();
    });

    it('returns true for a superAdmin', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 9, superAdmin: true } },
          params: { id: 1 },
        }),
      });
      expect(await adminGuard.canActivate(context)).toBeTruthy();
    });

    it('returns false when no org id can be resolved', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 2, superAdmin: false } },
          params: {},
        }),
      });
      expect(await adminGuard.canActivate(context)).toBeFalsy();
    });

    it('returns true for the organization owner', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 2, superAdmin: false } },
          params: { id: 1 },
        }),
      });
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 2,
        name: 'Geekway',
        users: [],
      } as never);
      expect(await adminGuard.canActivate(context)).toBeTruthy();
    });

    it('returns true for an organization admin', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 2, superAdmin: false } },
          params: { id: 1 },
        }),
      });
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 99,
        name: 'Geekway',
        users: [{ id: 1, userId: 2, admin: true }],
      } as never);
      expect(await adminGuard.canActivate(context)).toBeTruthy();
    });

    it('returns false for a non-admin (librarian) org member', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 2, superAdmin: false } },
          params: { id: 1 },
        }),
      });
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 99,
        name: 'Geekway',
        users: [
          { id: 1, userId: 2, admin: false, geekGuide: false, librarian: true },
        ],
      } as never);
      expect(await adminGuard.canActivate(context)).toBeFalsy();
    });

    it('resolves the org id from body.organizationId as a last resort', async () => {
      const context = createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 2, superAdmin: false } },
          params: {},
          body: { organizationId: 1 },
        }),
      });
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 2,
        name: 'Geekway',
        users: [],
      } as never);
      expect(await adminGuard.canActivate(context)).toBeTruthy();
    });
  });

  // Routes such as POST /userConPerm/convention/:conId/addUser name only a
  // convention, so the guard has to look up which organization owns it.
  describe('admin guard with a convention', () => {
    const contextFor = (request: object) =>
      createMock<ExecutionContext>({
        getArgByIndex: () => ({
          user: { user: { id: 2, superAdmin: false } },
          ...request,
        }),
      });

    const mockOrg = (org: object) =>
      mockCtx.prisma.organization.findUnique.mockResolvedValue({
        id: 1,
        ownerId: 99,
        name: 'Geekway',
        users: [],
        ...org,
      } as never);

    beforeEach(() => {
      mockCtx.prisma.convention.findUnique.mockResolvedValue({
        id: 5,
        organizationId: 1,
      } as never);
    });

    it("lets in an admin of the convention's organization", async () => {
      mockOrg({ users: [{ id: 1, userId: 2, admin: true }] });

      expect(
        await adminGuard.canActivate(contextFor({ params: { conId: '5' } })),
      ).toBe(true);
      expect(mockCtx.prisma.convention.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 5 } }),
      );
      expect(mockCtx.prisma.organization.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1 } }),
      );
    });

    it("keeps out someone who is not an admin of the convention's organization", async () => {
      mockOrg({ users: [{ id: 1, userId: 2, admin: false }] });

      expect(
        await adminGuard.canActivate(contextFor({ params: { conId: '5' } })),
      ).toBe(false);
    });

    it('accepts a matching organization id', async () => {
      mockOrg({ ownerId: 2 });

      expect(
        await adminGuard.canActivate(
          contextFor({ params: { conId: '5', orgId: '1' } }),
        ),
      ).toBe(true);
    });

    // The user owns every organization here, so only the mismatch can refuse.
    it.each([
      ['params.id', { params: { conId: '5', id: '3' } }],
      ['params.orgId', { params: { conId: '5', orgId: '3' } }],
      [
        'body.organizationId',
        { params: { conId: '5' }, body: { organizationId: 3 } },
      ],
    ])(
      'refuses a convention of another organization than %s',
      async (_, request) => {
        mockOrg({ ownerId: 2 });

        expect(await adminGuard.canActivate(contextFor(request))).toBe(false);
      },
    );

    it.each([
      ['alone', { conId: '5' }],
      ['with an organization id', { conId: '5', orgId: '1' }],
    ])('refuses a convention that does not exist, %s', async (_, params) => {
      mockCtx.prisma.convention.findUnique.mockResolvedValue(null);
      mockOrg({ ownerId: 2 });

      expect(await adminGuard.canActivate(contextFor({ params }))).toBe(false);
    });
  });
});
