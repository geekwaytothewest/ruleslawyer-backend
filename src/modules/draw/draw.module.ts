import { Module } from '@nestjs/common';
import { DrawController } from '../../controllers/draw/draw.controller';
import { DrawService } from '../../services/draw/draw.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';
import { PushModule } from '../push/push.module';

@Module({
  imports: [ConventionModule, OrganizationModule, PushModule],
  controllers: [DrawController],
  providers: [DrawService, PrismaService],
  exports: [DrawService],
})
export class DrawModule {}
