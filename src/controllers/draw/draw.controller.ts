import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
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
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ThrottleExpensive } from '../../guards/auth/rate-limit';
import { ConventionAdminGuard } from '../../guards/convention/convention-admin.guard';
import { OrganizationAdminGuard } from '../../guards/organization/organization-admin.guard';
import { DrawService } from '../../services/draw/draw.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { PushService } from '../../services/push/push.service';
import { CertifyDrawDto, DrawOptionsDto, RedrawDto } from './dto/draw.dto';

// Play and Win and door prize draws. Admins of the convention or its organization may run and
// view them, but only the organization's admins may certify one. Nobody else may
// even view them: winners are provisional until certified.
@ApiTags('draws')
@ApiBearerAuth('jwt')
@ApiNotFoundResponse({ description: 'No such collection or draw.' })
@UseGuards(JwtAuthGuard, ConventionAdminGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller('con/:conId/collection/:colId')
export class DrawController {
  ctx: Context;

  constructor(
    private readonly drawService: DrawService,
    private readonly pushService: PushService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @ApiOkResponse({
    description:
      'What a draw with these options would work with, before running it.',
  })
  @Get('summary')
  async summary(
    @Param('conId', ParseIntPipe) conventionId: number,
    @Param('colId', ParseIntPipe) collectionId: number,
    @Query() options: DrawOptionsDto,
  ) {
    return await this.drawService.summary(
      { conventionId, collectionId },
      options,
      this.ctx,
    );
  }

  @ApiOkResponse({
    description: 'All draws, newest first, including voided ones.',
  })
  @Get()
  async draws(
    @Param('conId', ParseIntPipe) conventionId: number,
    @Param('colId', ParseIntPipe) collectionId: number,
  ) {
    return await this.drawService.draws(
      { conventionId, collectionId },
      this.ctx,
    );
  }

  @ApiCreatedResponse({
    description: 'The provisional draw, with any copies nobody could win.',
  })
  @ApiConflictResponse({
    description: 'Already drawn or certified, or not ready to draw.',
  })
  @ThrottleExpensive()
  @Post()
  async draw(
    @Param('conId', ParseIntPipe) conventionId: number,
    @Param('colId', ParseIntPipe) collectionId: number,
    @Body() options: DrawOptionsDto,
    @Req() request: any,
  ) {
    return await this.drawService.draw(
      { conventionId, collectionId },
      options ?? {},
      request.user.user.id,
      this.ctx,
    );
  }

  @ApiCreatedResponse({ description: 'The new provisional draw.' })
  @ApiConflictResponse({ description: 'Certified, or not ready to draw.' })
  @ThrottleExpensive()
  @Post('redraw')
  async redraw(
    @Param('conId', ParseIntPipe) conventionId: number,
    @Param('colId', ParseIntPipe) collectionId: number,
    @Body() { drawId, reason, ...options }: RedrawDto,
    @Req() request: any,
  ) {
    return await this.drawService.redraw(
      { conventionId, collectionId },
      { drawId, reason },
      options,
      request.user.user.id,
      this.ctx,
    );
  }

  @ApiCreatedResponse({ description: 'The certified draw.' })
  @ApiConflictResponse({
    description: 'Already certified, or some wins are no longer valid.',
  })
  @UseGuards(OrganizationAdminGuard)
  @Post('certify')
  async certify(
    @Param('conId', ParseIntPipe) conventionId: number,
    @Param('colId', ParseIntPipe) collectionId: number,
    @Body() { drawId }: CertifyDrawDto,
    @Req() request: any,
  ) {
    const draw = await this.drawService.certify(
      { conventionId, collectionId },
      drawId,
      request.user.user.id,
      this.ctx,
    );

    // In the background: the draw is final whether or not anyone is reached,
    // and sending can take a while.
    void this.pushService.notifyPrizeWinners(drawId, this.ctx);

    return draw;
  }
}
