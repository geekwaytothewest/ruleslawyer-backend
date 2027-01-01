import { Module } from '@nestjs/common';
import { PlayAndWinController } from '../../controllers/play-and-win/play-and-win.controller';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { PlayAndWinService } from '../../services/play-and-win/play-and-win.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { CheckOutModule } from '../check-out/check-out.module';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';

@Module({
  imports: [CheckOutModule, ConventionModule, OrganizationModule],
  controllers: [PlayAndWinController],
  providers: [PlayAndWinService, AttendeeService, PrismaService],
})
export class PlayAndWinModule {}
