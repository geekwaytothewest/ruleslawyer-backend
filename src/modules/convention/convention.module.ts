import { HttpModule } from 'nestjs-http-promise';
import { Module, forwardRef } from '@nestjs/common';
import { ConventionController } from '../../controllers/convention/convention.controller';
import { ConventionService } from '../../services/convention/convention.service';
import { TabletopeventsService } from '../../services/tabletopevents/tabletopevents.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { AttendeeModule } from '../attendee/attendee.module';
import { CheckOutModule } from '../check-out/check-out.module';
import { ConventionReadGuard } from '../../guards/convention/convention-read.guard';
import { ConventionWriteGuard } from '../../guards/convention/convention-write.guard';
import { OrganizationModule } from '../organization/organization.module';
import { CollectionModule } from '../collection/collection.module';
import { UserService } from '../../services/user/user.service';
import { UserConventionPermissionsService } from '../../services/user-convention-permissions/user-convention-permissions.service';

@Module({
  imports: [
    HttpModule,
    AttendeeModule,
    CheckOutModule,
    forwardRef(() => CollectionModule),
    forwardRef(() => OrganizationModule),
  ],
  controllers: [ConventionController],
  providers: [
    ConventionService,
    TabletopeventsService,
    PrismaService,
    ConventionReadGuard,
    ConventionWriteGuard,
    // For linking users to attendees. Provided directly rather than imported:
    // UserConventionPermissionsModule imports this module, so importing it
    // back would be circular. Both services are stateless.
    UserService,
    UserConventionPermissionsService,
  ],
  exports: [ConventionService, ConventionReadGuard, ConventionWriteGuard],
})
export class ConventionModule {}
