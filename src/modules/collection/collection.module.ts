import { Module, forwardRef } from '@nestjs/common';
import { CollectionService } from '../../services/collection/collection.service';
import { CopyModule } from '../copy/copy.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CollectionController } from '../../controllers/collection/collection.controller';
import { AttendeeModule } from '../attendee/attendee.module';
import { CollectionReadGuard } from '../../guards/collection/collection-read.guard';
import { CollectionWriteGuard } from '../../guards/collection/collection-write.guard';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';
import { CheckOutModule } from '../check-out/check-out.module';

@Module({
  imports: [
    PrismaModule,
    CopyModule,
    AttendeeModule,
    forwardRef(() => ConventionModule),
    forwardRef(() => OrganizationModule),
    CheckOutModule,
  ],
  controllers: [CollectionController],
  providers: [CollectionService, CollectionReadGuard, CollectionWriteGuard],
  exports: [CollectionService],
})
export class CollectionModule {}
