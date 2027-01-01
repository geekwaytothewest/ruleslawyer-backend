import { Module } from '@nestjs/common';
import { CopyController } from '../../controllers/copy/copy.controller';
import { CopyService } from '../../services/copy/copy.service';
import { PrismaModule } from '../prisma/prisma.module';
import { OrganizationService } from '../../services/organization/organization.service';
import { CopyGuard } from '../../guards/copy/copy.guard';

@Module({
  imports: [PrismaModule],
  controllers: [CopyController],
  providers: [CopyService, OrganizationService, CopyGuard],
  exports: [CopyService, CopyGuard],
})
export class CopyModule {}
