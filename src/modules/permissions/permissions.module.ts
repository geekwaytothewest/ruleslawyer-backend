import { Module } from '@nestjs/common';
import { PermissionsController } from '../../controllers/permissions/permissions.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { UserModule } from '../user/user.module';
import { UserOrganizationPermissionsModule } from '../user-organization-permissions/user-organization-permissions.module';
import { UserConventionPermissionsModule } from '../user-convention-permissions/user-convention-permissions.module';

@Module({
  imports: [
    PrismaModule,
    UserModule,
    UserOrganizationPermissionsModule,
    UserConventionPermissionsModule,
  ],
  controllers: [PermissionsController],
})
export class PermissionsModule {}
