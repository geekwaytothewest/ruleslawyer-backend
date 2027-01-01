import { Module } from '@nestjs/common';
import { PlayAndWinController } from '../../controllers/play-and-win/play-and-win.controller';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { PlayAndWinService } from '../../services/play-and-win/play-and-win.service';
import { PrismaModule } from '../prisma/prisma.module';
import { CheckOutModule } from '../check-out/check-out.module';
import { ConventionModule } from '../convention/convention.module';
import { OrganizationModule } from '../organization/organization.module';

@Module({
  imports: [PrismaModule, CheckOutModule, ConventionModule, OrganizationModule],
  controllers: [PlayAndWinController],
  providers: [PlayAndWinService, AttendeeService],
})
export class PlayAndWinModule {}
