import { UserConventionPermissions } from '@prisma/client';

// Scalar response shape for UserConventionPermissions. See user.entity.ts.
export class UserConventionPermissionsEntity implements UserConventionPermissions {
  id: number;
  userId: number;
  conventionId: number;
  /** Full administrative control of the convention. */
  admin: boolean;
  /** Geek guide (volunteer) of this convention; grants no access. */
  geekGuide: boolean;
  /** Staff access for running the library. */
  librarian: boolean;
  /** Access to the convention's kiosk interface. */
  kiosk: boolean;
  /** Standard attendee-level access. */
  attendee: boolean;
}
