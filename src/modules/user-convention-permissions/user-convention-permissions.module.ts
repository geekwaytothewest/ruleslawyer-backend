import { HttpModule } from 'nestjs-http-promise';
import { Module } from '@nestjs/common';
import { UserConventionPermissionsController } from '../../controllers/user-convention-permissions/user-convention-permissions.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { UserConventionPermissionsService } from '../../services/user-convention-permissions/user-convention-permissions.service';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';
import { UserModule } from '../user/user.module';

@Module({
  imports: [
    PrismaModule,
    HttpModule,
    ConventionModule,
    OrganizationModule,
    UserModule,
  ],
  controllers: [UserConventionPermissionsController],
  providers: [UserConventionPermissionsService],
  exports: [UserConventionPermissionsService],
})
export class UserConventionPermissionsModule {}
