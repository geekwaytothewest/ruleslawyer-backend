import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CheckOutEntity } from '../../common/entities/check-out.entity';
import {
  KioskCheckOutsEntity,
  PlayEntryCheckOutEntity,
  PlayerSearchAttendeeEntity,
  PlayerSearchResultEntity,
} from '../../common/entities/play-entry.entity';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ConventionKioskGuard } from '../../guards/convention/convention-kiosk.guard';
import { PlayAndWinService } from '../../services/play-and-win/play-and-win.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { SubmitPlayDto } from '../user/dto/submit-play.dto';
import { KioskCheckOutsDto } from './dto/kiosk-check-outs.dto';

// The Play and Win kiosk at a convention. The play routes match the attendee's
// own (/user/:id/play/:checkOutId), except that a play can't be edited here.
@ApiTags('play-and-win')
@ApiBearerAuth('jwt')
@UseGuards(JwtAuthGuard, ConventionKioskGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller('con/:conId')
export class PlayAndWinController {
  ctx: Context;

  constructor(
    private readonly playAndWinService: PlayAndWinService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @ApiOkResponse({
    type: KioskCheckOutsEntity,
    description:
      "The badge's Play and Win checkouts that are checked in but not yet submitted, newest first.",
  })
  @ApiNotFoundResponse({
    description: 'No such badge at the convention, or it was reported lost.',
  })
  @ApiConflictResponse({ description: 'Play and Win is closed.' })
  @Get('checkOuts')
  async checkOuts(
    @Param('conId', ParseIntPipe) conId: number,
    @Query() { badgeNumber }: KioskCheckOutsDto,
  ) {
    return await this.playAndWinService.checkOuts(conId, badgeNumber, this.ctx);
  }

  @ApiOkResponse({ type: PlayEntryCheckOutEntity })
  @ApiNotFoundResponse({ description: 'No such checkout at the convention.' })
  @Get('play/:checkOutId')
  async playEntry(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
  ) {
    return await this.playAndWinService.playEntry(conId, checkOutId, this.ctx);
  }

  @ApiOkResponse({ type: PlayerSearchResultEntity })
  @ApiNotFoundResponse({ description: 'No such checkout at the convention.' })
  @ApiConflictResponse({ description: 'The checkout cannot take players.' })
  @Get('play/:checkOutId/attendees')
  async searchPlayers(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
    @Query('search') search: string,
  ) {
    return await this.playAndWinService.searchPlayers(
      conId,
      checkOutId,
      search,
      this.ctx,
    );
  }

  @ApiOkResponse({
    type: PlayerSearchAttendeeEntity,
    isArray: true,
    description:
      'People the badge on the checkout has played with at the convention, most plays together first.',
  })
  @ApiNotFoundResponse({ description: 'No such checkout at the convention.' })
  @ApiConflictResponse({ description: 'The checkout cannot take players.' })
  @Get('play/:checkOutId/previous-players')
  async previousPlayers(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
  ) {
    return await this.playAndWinService.previousPlayers(
      conId,
      checkOutId,
      this.ctx,
    );
  }

  @ApiCreatedResponse({
    type: CheckOutEntity,
    description: 'The checkout, now submitted.',
  })
  @ApiNotFoundResponse({ description: 'No such checkout at the convention.' })
  @ApiConflictResponse({
    description:
      'The checkout cannot take a play: not a Play and Win game, Play and Win is closed, not checked in, or already submitted.',
  })
  @Post('play/:checkOutId')
  async submitPlay(
    @Param('conId', ParseIntPipe) conId: number,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
    @Body() body: SubmitPlayDto,
  ) {
    return await this.playAndWinService.submitPlay(
      conId,
      checkOutId,
      body,
      this.ctx,
    );
  }
}
