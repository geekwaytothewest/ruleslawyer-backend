import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AttendeeModule } from '../attendee/attendee.module';
import { CheckOutService } from '../../services/check-out/check-out.service';
import { CopyModule } from '../copy/copy.module';
import { CheckOutGuard } from '../../guards/check-out/check-out.guard';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';
import { TabletopeventsService } from '../../services/tabletopevents/tabletopevents.service';
import { HttpModule } from 'nestjs-http-promise';
import { GameService } from '../../services/game/game.service';
import { BoardGameGeekService } from '../../services/boardgamegeek/boardgamegeek.service';

@Module({
  imports: [PrismaModule, AttendeeModule, CopyModule, HttpModule],
  controllers: [],
  providers: [
    CheckOutService,
    CheckOutGuard,
    ConventionService,
    OrganizationService,
    TabletopeventsService,
    BoardGameGeekService,
    GameService,
  ],
  exports: [CheckOutService],
})
export class CheckOutModule {}
