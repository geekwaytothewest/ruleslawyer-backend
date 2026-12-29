import { UserOrganizationPermissions } from '@prisma/client';

// Scalar response shape for UserOrganizationPermissions. See user.entity.ts.
export class UserOrganizationPermissionsEntity implements UserOrganizationPermissions {
  id: number;
  userId: number;
  organizationId: number;
  /** Full administrative control of the organization. */
  admin: boolean;
  /** Geek guide (volunteer) of the organization; grants no access. */
  geekGuide: boolean;
  /** Staff access for running the library. */
  librarian: boolean;
  /** Access to the convention's kiosk interface. */
  kiosk: boolean;
  /** View-only access. */
  readOnly: boolean;
}
