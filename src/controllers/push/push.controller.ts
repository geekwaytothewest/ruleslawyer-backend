import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { PushService } from '../../services/push/push.service';
import {
  PushEndpointDto,
  PushSubscriptionDto,
} from './dto/push-subscription.dto';

// Where a signed-in user's browsers sign up for push notifications. Everything
// here is about the caller's own account.
@ApiTags('push')
@ApiBearerAuth('jwt')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
@Controller()
export class PushController {
  ctx: Context;

  constructor(
    private readonly pushService: PushService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @ApiOkResponse({
    description:
      'publicKey is the VAPID key to subscribe with; null when push notifications are not set up.',
  })
  @Get('key')
  key(): { publicKey: string | null } {
    return { publicKey: this.pushService.publicKey };
  }

  @ApiNoContentResponse({
    description: "The user's notifications now go to this browser.",
  })
  @ApiBadRequestResponse({ description: 'Not a browser push subscription.' })
  @HttpCode(204)
  @Post('subscription')
  async subscribe(@Body() body: PushSubscriptionDto, @Req() request: any) {
    await this.pushService.subscribe(request.user.user.id, body, this.ctx);
  }

  @ApiNoContentResponse({
    description: "The user's notifications no longer go to this browser.",
  })
  @HttpCode(204)
  @Delete('subscription')
  async unsubscribe(
    @Body() { endpoint }: PushEndpointDto,
    @Req() request: any,
  ) {
    await this.pushService.unsubscribe(
      request.user.user.id,
      endpoint,
      this.ctx,
    );
  }
}
