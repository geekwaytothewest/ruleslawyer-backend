import {
  Body,
  Controller,
  Post,
  UseGuards,
  UsePipes,
  ValidationPipe,
  NotFoundException,
  ConflictException,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiBadRequestResponse,
  ApiUnauthorizedResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
  ApiOperation,
} from '@nestjs/swagger';
import { Prisma, PrismaClient } from '@prisma/client';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ThrottleGuessable } from '../../guards/auth/rate-limit';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { SuccessEntity } from '../../common/entities/success.entity';
import { ConnectBadgeDto } from './dto/connect-badge.dto';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { UserConventionPermissionsService } from '../../services/user-convention-permissions/user-convention-permissions.service';

@ApiTags('qr')
@ApiBearerAuth('jwt')
@Controller()
export class QrController {
  ctx: Context;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly attendeeService: AttendeeService,
    private readonly userConventionPermissionsService: UserConventionPermissionsService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Claim a badge for the logged-in user',
    description:
      'Links the attendee matching the QR code, badge name, and badge number to the current user checks the badge in, and grants them attendee access to that convention.',
  })
  @ApiCreatedResponse({
    type: SuccessEntity,
    description: 'Badge linked to the current user.',
  })
  @ApiBadRequestResponse({
    description: 'A field is missing, empty, or not a string.',
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT.' })
  @ApiNotFoundResponse({
    description: 'No attendee matches the QR code, name, and badge number.',
  })
  @ApiConflictResponse({
    description:
      'The badge is already claimed, or the user already holds a badge at this convention.',
  })
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ThrottleGuessable()
  @Post()
  async connectBadgeToAttendee(
    @Body() body: ConnectBadgeDto,
    @Req() req,
  ): Promise<SuccessEntity> {
    const { qrCode, name, badgeNumber } = body;

    const user = req.user?.user;

    const attendeeBadge = await this.attendeeService.attendeeQrCodeLookup(
      qrCode,
      name,
      badgeNumber,
      this.ctx,
    );

    if (!attendeeBadge) {
      return Promise.reject(
        new NotFoundException(
          'No attendee matches that QR Code, name, and badge combination',
        ),
      );
    }

    if (attendeeBadge.userId) {
      return Promise.reject(
        new ConflictException(
          'This badge has already been registered to a user.',
        ),
      );
    }

    const userAlreadyRegistered =
      await this.attendeeService.getByUserIdAndConvention(
        user.id,
        attendeeBadge.conventionId,
        this.ctx,
      );

    if (userAlreadyRegistered) {
      return Promise.reject(
        new ConflictException(
          'The current user is already registered to this convention.',
        ),
      );
    }

    // Link the badge and grant attendee access atomically: if either write
    // fails, neither sticks, so the user can simply retry.
    try {
      await this.ctx.prisma.$transaction(async (tx) => {
        const txCtx: Context = { prisma: tx as PrismaClient };

        // `userId: null` in the where makes this a compare-and-set: if someone
        // else claimed the badge since our check above, it matches no row.
        await this.attendeeService.updateAttendee(
          {
            where: { id: attendeeBadge.id, userId: null },
            // The code is on the badge, so whoever scans it has picked it up.
            data: { user: { connect: { id: user.id } }, checkedIn: true },
          },
          txCtx,
        );

        await this.userConventionPermissionsService.upsertPermissions(
          user.id,
          attendeeBadge.conventionId,
          { attendee: true },
          txCtx,
        );
      });
    } catch (ex) {
      if (ex instanceof Prisma.PrismaClientKnownRequestError) {
        // P2025: the badge was claimed by someone else between check and write.
        // P2002: this user claimed another badge at this convention concurrently
        // (Attendee @@unique([conventionId, userId])).
        if (ex.code === 'P2025' || ex.code === 'P2002') {
          return Promise.reject(
            new ConflictException(
              'This badge or user was just registered. Please refresh and try again.',
            ),
          );
        }
      }
      return Promise.reject(ex);
    }

    return {
      success: true,
    };
  }
}
