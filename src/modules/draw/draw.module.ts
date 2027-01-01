import { Module } from '@nestjs/common';
import { DrawController } from '../../controllers/draw/draw.controller';
import { DrawService } from '../../services/draw/draw.service';
import { PrismaModule } from '../prisma/prisma.module';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';
import { PushModule } from '../push/push.module';

@Module({
  imports: [PrismaModule, ConventionModule, OrganizationModule, PushModule],
  controllers: [DrawController],
  providers: [DrawService],
  exports: [DrawService],
})
export class DrawModule {}
