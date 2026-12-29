import { Test, TestingModule } from '@nestjs/testing';
import { ExecutionContext } from '@nestjs/common';
import { createMock } from '@golevelup/ts-jest';
import { MockContext, createMockContext } from '../../services/prisma/context';
import { AttendeeWriteGuard } from './attendee-write.guard';
import { AttendeeModule } from '../../modules/attendee/attendee.module';

describe('AttendeeWriteGuard', () => {
  let guard: AttendeeWriteGuard;
  let mockCtx: MockContext;

  const contextFor = (user: any, id: any = 1) =>
    createMock<ExecutionContext>({
      getArgByIndex: () => ({
        user: user ? { user } : undefined,
        params: { id },
      }),
    });

  // Attendee 1 at convention 10 (org 20), whose badge belongs to user 5.
  const mockAttendee = () =>
    mockCtx.prisma.attendee.findUnique.mockResolvedValue({
      id: 1,
      conventionId: 10,
      userId: 5,
    } as any);

  const mockConventionUsers = (users: any[]) =>
    mockCtx.prisma.convention.findUnique.mockResolvedValue({
      id: 10,
      organizationId: 20,
      users,
    } as any);

  const mockOrganization = (users: any[] = [], ownerId = 1) =>
    mockCtx.prisma.organization.findUnique.mockResolvedValue({
      id: 20,
      ownerId,
      users,
    } as any);

  beforeEach(async () => {
    mockCtx = createMockContext();
    const module: TestingModule = await Test.createTestingModule({
      imports: [AttendeeModule],
    }).compile();

    guard = module.get<AttendeeWriteGuard>(AttendeeWriteGuard);
    guard.ctx = mockCtx;
  });

  it('returns false with no user', async () => {
    await expect(guard.canActivate(contextFor(undefined))).resolves.toBe(false);
  });

  it('returns false when the attendee does not exist', async () => {
    mockCtx.prisma.attendee.findUnique.mockResolvedValue(null);

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: true })),
    ).resolves.toBe(false);
  });

  it('allows a super admin', async () => {
    mockAttendee();

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: true })),
    ).resolves.toBe(true);
  });

  it('does not let attendees edit their own record', async () => {
    mockAttendee();
    mockConventionUsers([{ userId: 5, attendee: true }]);
    mockOrganization();

    await expect(
      guard.canActivate(contextFor({ id: 5, superAdmin: false })),
    ).resolves.toBe(false);
  });

  it('allows a convention admin', async () => {
    mockAttendee();
    mockConventionUsers([{ userId: 2, admin: true }]);

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: false })),
    ).resolves.toBe(true);
  });

  it('allows an org admin', async () => {
    mockAttendee();
    mockConventionUsers([]);
    mockOrganization([{ userId: 2, admin: true }]);

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: false })),
    ).resolves.toBe(true);
  });

  it('rejects a librarian of the convention and organization', async () => {
    const librarian = { userId: 2, admin: false, librarian: true };
    mockAttendee();
    mockConventionUsers([librarian]);
    mockOrganization([librarian]);

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: false })),
    ).resolves.toBe(false);
  });

  it('allows the org owner', async () => {
    mockAttendee();
    mockConventionUsers([]);
    mockOrganization([], 2);

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: false })),
    ).resolves.toBe(true);
  });

  it('rejects a convention kiosk user', async () => {
    mockAttendee();
    mockConventionUsers([{ userId: 2, kiosk: true }]);
    mockOrganization();

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: false })),
    ).resolves.toBe(false);
  });

  it('rejects an org kiosk user', async () => {
    mockAttendee();
    mockConventionUsers([]);
    mockOrganization([{ userId: 2, kiosk: true }]);

    await expect(
      guard.canActivate(contextFor({ id: 2, superAdmin: false })),
    ).resolves.toBe(false);
  });
});
