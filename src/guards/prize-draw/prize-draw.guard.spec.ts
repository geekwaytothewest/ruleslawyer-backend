import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext } from '@nestjs/common';
import { createMock } from '@golevelup/ts-jest';
import { MockContext, createMockContext } from '../../services/prisma/context';
import { PrizeDrawGuard } from './prize-draw.guard';
import { LegacyModule } from '../../modules/legacy/legacy.module';

const noRoles = {
  admin: false,
  geekGuide: false,
  librarian: false,
  attendee: false,
  kiosk: false,
};

const contextFor = (request: any) =>
  createMock<ExecutionContext>({
    getArgByIndex: () => request,
  });

const requestFor = (user: any, extra: any = {}) => ({
  user: { user, ...extra },
  params: { orgId: '1', conId: '2' },
});

describe('PrizeDrawGuard', () => {
  let guard: PrizeDrawGuard;
  let mockCtx: MockContext;

  const conWithRole = (userId: number, roles: Partial<typeof noRoles>) =>
    mockCtx.prisma.convention.findUnique.mockResolvedValue({
      id: 2,
      organizationId: 1,
      users: [{ userId, ...noRoles, ...roles }],
    } as any);

  beforeEach(async () => {
    mockCtx = createMockContext();
    const module: TestingModule = await Test.createTestingModule({
      imports: [LegacyModule],
    }).compile();

    guard = module.get<PrizeDrawGuard>(PrizeDrawGuard);
    guard.ctx = mockCtx;
  });

  it('denies a request with no user', async () => {
    expect(await guard.canActivate(contextFor({ params: {} }))).toBe(false);
  });

  it('denies when the convention does not exist', async () => {
    mockCtx.prisma.convention.findUnique.mockResolvedValue(null);

    const context = contextFor(requestFor({ id: 9, superAdmin: true }));

    expect(await guard.canActivate(context)).toBe(false);
  });

  it('denies when the convention belongs to another organization', async () => {
    mockCtx.prisma.convention.findUnique.mockResolvedValue({
      id: 2,
      organizationId: 3,
      users: [],
    } as any);

    const context = contextFor(requestFor({ id: 9, superAdmin: true }));

    expect(await guard.canActivate(context)).toBe(false);
  });

  it('allows a super admin', async () => {
    conWithRole(1, {});

    const context = contextFor(requestFor({ id: 9, superAdmin: true }));

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('allows a convention admin', async () => {
    conWithRole(9, { admin: true });

    const context = contextFor(requestFor({ id: 9, superAdmin: false }));

    expect(await guard.canActivate(context)).toBe(true);
  });

  it.each([
    ['attendee', { attendee: true }],
    ['geekGuide', { geekGuide: true }],
    ['librarian', { librarian: true }],
    ['kiosk', { kiosk: true }],
  ])('denies a person who is only a convention %s', async (_role, roles) => {
    conWithRole(9, roles);
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 1,
      ownerId: 1,
      users: [],
    } as any);

    const context = contextFor(requestFor({ id: 9, superAdmin: false }));

    expect(await guard.canActivate(context)).toBe(false);
  });

  it('allows the organization owner', async () => {
    conWithRole(1, {});
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 1,
      ownerId: 9,
      users: [],
    } as any);

    const context = contextFor(requestFor({ id: 9, superAdmin: false }));

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('allows an organization admin', async () => {
    conWithRole(1, {});
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 1,
      ownerId: 1,
      users: [{ userId: 9, admin: true }],
    } as any);

    const context = contextFor(requestFor({ id: 9, superAdmin: false }));

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('allows an app client whose account is an attendee there', async () => {
    conWithRole(9, { attendee: true });

    const context = contextFor(
      requestFor({ id: 9, superAdmin: false }, { m2mClientId: 'picker' }),
    );

    expect(await guard.canActivate(context)).toBe(true);
  });

  it('denies an app client with no role at the convention', async () => {
    conWithRole(1, { attendee: true });

    const context = contextFor(
      requestFor({ id: 9, superAdmin: false }, { m2mClientId: 'picker' }),
    );

    expect(await guard.canActivate(context)).toBe(false);
  });
});
