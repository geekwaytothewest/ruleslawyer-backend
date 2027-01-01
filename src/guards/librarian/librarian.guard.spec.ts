import { ExecutionContext } from '@nestjs/common';
import { createMock } from '@golevelup/ts-jest';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { LibrarianGuard } from './librarian.guard';

describe('LibrarianGuard', () => {
  const conventionWithUsers = jest.fn();
  const organizationWithUsers = jest.fn();
  const guard = new LibrarianGuard(
    { conventionWithUsers } as unknown as ConventionService,
    { organizationWithUsers } as unknown as OrganizationService,
    {} as PrismaService,
  );

  const activate = (user: object | undefined, conId: string = '3') =>
    guard.canActivate(
      createMock<ExecutionContext>({
        getArgByIndex: () => ({ user: { user }, params: { conId } }),
      }),
    );

  const member = (roles: object) => ({
    userId: 9,
    admin: false,
    librarian: false,
    ...roles,
  });

  const mockUsers = ({
    convention = [],
    organization = [],
    ownerId = 1,
  }: {
    convention?: object[];
    organization?: object[];
    ownerId?: number;
  }) => {
    conventionWithUsers.mockResolvedValue({
      id: 3,
      organizationId: 7,
      users: convention,
    });
    organizationWithUsers.mockResolvedValue({
      id: 7,
      ownerId,
      users: organization,
    });
  };

  beforeEach(() => {
    jest.resetAllMocks();
    mockUsers({});
  });

  it.each([
    ['convention librarians', { convention: [member({ librarian: true })] }],
    ['convention admins', { convention: [member({ admin: true })] }],
    [
      'organization librarians',
      { organization: [member({ librarian: true })] },
    ],
    ['organization admins', { organization: [member({ admin: true })] }],
    ['the organization owner', { ownerId: 9 }],
  ])('lets in %s', async (_label, users) => {
    mockUsers(users);
    await expect(activate({ id: 9 })).resolves.toBe(true);
  });

  it('checks the organization the convention belongs to', async () => {
    await activate({ id: 9 });
    expect(organizationWithUsers.mock.calls[0][0]).toEqual({ id: 7 });
  });

  it('lets in super admins', async () => {
    await expect(activate({ id: 9, superAdmin: true })).resolves.toBe(true);
  });

  it.each([
    ['strangers', {}],
    [
      'other roles',
      {
        convention: [member({ attendee: true, geekGuide: true, kiosk: true })],
        organization: [member({ readOnly: true, geekGuide: true })],
      },
    ],
    [
      "someone else's role",
      {
        convention: [{ id: 9, userId: 2, librarian: true }],
        organization: [{ id: 9, userId: 2, admin: true }],
      },
    ],
  ])('keeps out %s', async (_label, users) => {
    mockUsers(users);
    await expect(activate({ id: 9 })).resolves.toBe(false);
  });

  it('keeps out signed-out callers', async () => {
    await expect(activate(undefined)).resolves.toBe(false);
  });

  it('keeps everyone out of a missing convention', async () => {
    conventionWithUsers.mockResolvedValue(null);
    await expect(activate({ id: 9 })).resolves.toBe(false);
  });

  it('keeps out non-staff when the organization is missing', async () => {
    organizationWithUsers.mockResolvedValue(null);
    await expect(activate({ id: 9 })).resolves.toBe(false);
  });

  it('rejects a bad convention id without querying', async () => {
    await expect(activate({ id: 9 }, 'abc')).resolves.toBe(false);
    expect(conventionWithUsers).not.toHaveBeenCalled();
  });
});
