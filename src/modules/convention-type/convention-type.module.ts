import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { OrganizationService } from '../../services/organization/organization.service';
import { ConventionTypeController } from '../../controllers/convention-type/convention-type.controller';
import { ConventionTypeService } from '../../services/convention-type/convention-type.service';
import { ConventionTypeGuard } from '../../guards/convention-type/convention-type.guard';

@Module({
  imports: [PrismaModule],
  controllers: [ConventionTypeController],
  providers: [OrganizationService, ConventionTypeService, ConventionTypeGuard],
  exports: [ConventionTypeService, ConventionTypeGuard],
})
export class ConventionTypeModule {}
