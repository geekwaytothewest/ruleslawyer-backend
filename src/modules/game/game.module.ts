import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { GameController } from '../../controllers/game/game.controller';
import { GameService } from '../../services/game/game.service';
import { GameGuard } from '../../guards/game/game.guard';
import { OrganizationService } from '../../services/organization/organization.service';
import { CopyModule } from '../copy/copy.module';
import { BoardGameGeekService } from '../../services/boardgamegeek/boardgamegeek.service';
import { HttpModule } from 'nestjs-http-promise';

@Module({
  controllers: [GameController],
  providers: [
    GameService,
    OrganizationService,
    GameGuard,
    BoardGameGeekService,
  ],
  exports: [GameService],
  imports: [PrismaModule, CopyModule, HttpModule],
})
export class GameModule {}
