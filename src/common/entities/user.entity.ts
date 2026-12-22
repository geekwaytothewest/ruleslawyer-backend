import { User } from '@prisma/client';

// Scalar response shape for User. `implements` keeps it in sync with the
// Prisma model at compile time; the @nestjs/swagger plugin infers @ApiProperty.
// auth0Sub is left out: PrismaService omits it from every query result.
export class UserEntity implements Omit<User, 'auth0Sub'> {
  id: number;
  email: string;
  name: string | null;
  username: string | null;
  /** Platform-wide administrator, bypassing scoped permission checks. */
  superAdmin: boolean;
  pronounsId: number | null;
}
