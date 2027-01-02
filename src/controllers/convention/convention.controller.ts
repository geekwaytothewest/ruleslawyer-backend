import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiAcceptedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import { Convention, Prisma, PrismaClient } from '@prisma/client';
import { ConventionEntity } from '../../common/entities/convention.entity';
import { ConventionWithCollectionsEntity } from '../../common/entities/convention-with-collections.entity';
import { ConventionWithTypeEntity } from '../../common/entities/convention-with-type.entity';
import { AttendeeEntity } from '../../common/entities/attendee.entity';
import { CheckInEntity } from '../../common/entities/check-in.entity';
import { UserSummaryEntity } from '../../common/entities/user-summary.entity';
import { CollectionEntity } from '../../common/entities/collection.entity';
import { ConventionCollectionsEntity } from '../../common/entities/convention-collections.entity';
import { CreateConventionDto } from './dto/create-convention.dto';
import { UpdateConventionDto } from './dto/update-convention.dto';
import { ImportAttendeesDto } from './dto/import-attendees.dto';
import { CreateAttendeeDto } from './dto/create-attendee.dto';
import { TransferBadgeDto } from './dto/transfer-badge.dto';
import { ReplaceBadgeDto } from './dto/replace-badge.dto';
import { LinkAttendeeUserDto } from './dto/link-attendee-user.dto';
import { CheckInAttendeeDto } from './dto/check-in-attendee.dto';
import { SetPrizeEligibilityDto } from './dto/set-prize-eligibility.dto';
import { PaginatedAttendeesDto } from './dto/paginated-attendees.dto';
import { CreateCollectionDto } from '../collection/dto/create-collection.dto';
import { ConventionService } from '../../services/convention/convention.service';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ThrottleExpensive } from '../../guards/auth/rate-limit';
import { SuperAdminGuard } from '../../guards/superAdmin/superAdmin.guard';
import { ConventionWriteGuard } from '../../guards/convention/convention-write.guard';
import { PrismaService } from '../../services/prisma/prisma.service';
import { Context } from '../../services/prisma/context';
import { AttendeeService } from '../../services/attendee/attendee.service';
import fastify = require('fastify');
import { CollectionWriteGuard } from '../../guards/collection/collection-write.guard';
import { CollectionService } from '../../services/collection/collection.service';
import { User } from '../../modules/authz/user.decorator';
import { ConventionAdminGuard } from '../../guards/convention/convention-admin.guard';
import { ConventionKioskGuard } from '../../guards/convention/convention-kiosk.guard';
import { ConventionReadGuard } from '../../guards/convention/convention-read.guard';
import { UserService } from '../../services/user/user.service';
import { UserConventionPermissionsService } from '../../services/user-convention-permissions/user-convention-permissions.service';

@ApiTags('conventions')
@ApiBearerAuth('jwt')
@Controller()
export class ConventionController {
  ctx: Context;

  constructor(
    private readonly conventionService: ConventionService,
    private readonly prismaService: PrismaService,
    private readonly attendeeService: AttendeeService,
    private readonly collectionService: CollectionService,
    private readonly userService: UserService,
    private readonly userConventionPermissionsService: UserConventionPermissionsService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @UseGuards(JwtAuthGuard, SuperAdminGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({ type: ConventionEntity })
  @Post()
  async createConvention(
    @Body() conventionData: CreateConventionDto,
  ): Promise<Convention | void> {
    return this.conventionService.createConvention(conventionData, this.ctx);
  }

  @UseGuards(JwtAuthGuard)
  @ApiOkResponse({ type: ConventionWithTypeEntity, isArray: true })
  @Get()
  async getConventions(@User() user: any) {
    return this.conventionService.conventions(user, this.ctx);
  }

  @UseGuards(JwtAuthGuard, ConventionReadGuard)
  @ApiOkResponse({ type: ConventionWithCollectionsEntity })
  @Get(':id')
  async getConvention(@Param('id') id: number) {
    const con = await this.conventionService
      .convention(
        {
          id: Number(id),
        },
        this.ctx,
      )
      .catch((error) => {
        return Promise.reject(error);
      });

    if (!con) {
      return Promise.reject(new NotFoundException());
    }

    return con;
  }

  @UseGuards(JwtAuthGuard, ConventionWriteGuard)
  @ApiOkResponse({ type: PaginatedAttendeesDto })
  @Get(':id/attendees')
  async getAttendees(
    @Param('id') id: number,
    @Query('limit') limit: string,
    @Query('filter') filter: string,
    @Query('page') page: string,
  ) {
    return this.conventionService.getAttendees(
      Number(id),
      Number(limit),
      filter,
      Number(page),
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({ type: ConventionEntity })
  @Put(':id')
  async updateConvention(
    @Param('id') id: number,
    @Body() conventionData: UpdateConventionDto,
  ) {
    return this.conventionService.updateConventionForOrganization(
      Number(id),
      conventionData,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @HttpCode(202)
  @ApiAcceptedResponse({
    description:
      'Import started in the background; progress is in the server logs.',
  })
  @ThrottleExpensive()
  @Post(':id/importAttendeesCSV')
  async importAttendeesCSV(
    @Req() request: fastify.FastifyRequest,
    @Param('id') id: number,
  ) {
    const file = await request.file();
    const buffer = await file?.toBuffer();

    if (buffer === undefined) {
      return Promise.reject(new BadRequestException('missing file'));
    }

    // Long-running: launch in the background and return 202 immediately so the
    // client (and any proxy) isn't holding a request open for minutes.
    return this.conventionService.startImportAttendeesCSV(buffer, id, this.ctx);
  }

  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @HttpCode(202)
  @ApiAcceptedResponse({
    description:
      'Import started in the background; progress is in the server logs.',
  })
  @ThrottleExpensive()
  @Post(':id/syncTabletopEventsAttendees')
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  async syncTabletopEventsAttendees(
    @Param('id') id: number,
    @Body() userData: ImportAttendeesDto,
  ) {
    // Long-running: launch in the background and return 202 immediately so the
    // client (and any proxy) isn't holding a request open for minutes.
    return this.conventionService.startSyncTabletopEventsAttendees(
      userData,
      id,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({ type: AttendeeEntity })
  @Post(':id/attendee')
  async createAttendee(
    @Param('id') id: number,
    @Body() attendee: CreateAttendeeDto,
  ) {
    if (attendee.convention.connect.id !== Number(id)) {
      return Promise.reject(new BadRequestException('convention id mismatch'));
    }

    return this.attendeeService.createAttendee(attendee, this.ctx);
  }

  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @ThrottleExpensive()
  @Get(':id/exportBadgeFile')
  @Header('Content-Type', 'text/csv')
  @Header('Content-Disposition', 'attachment; filename="badgeFile.csv"')
  @ApiOkResponse({
    description: 'CSV badge file as an attachment.',
    content: { 'text/csv': { schema: { type: 'string' } } },
  })
  async exportBadgeFile(@Param('id') id: number) {
    return await this.conventionService.exportBadgeFile(Number(id), this.ctx);
  }

  @UseGuards(JwtAuthGuard, ConventionWriteGuard, CollectionWriteGuard)
  @ApiOkResponse({ type: ConventionCollectionsEntity })
  @Post(':conId/conventionCollection/:colId')
  async attachCollection(
    @Param('conId') conId: number,
    @Param('colId') colId: any,
  ) {
    return await this.conventionService.attachCollection(
      conId,
      colId,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, ConventionWriteGuard, CollectionWriteGuard)
  @ApiOkResponse({ type: ConventionCollectionsEntity })
  @Delete(':conId/conventionCollection/:colId')
  async detachCollection(
    @Param('conId') conId: number,
    @Param('colId') colId: any,
  ) {
    return await this.conventionService.detachCollection(
      conId,
      colId,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, ConventionWriteGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @ApiOkResponse({ type: AttendeeEntity })
  @Put(':id/transferBadge')
  async transferBadge(@Param('id') id: string, @Body() data: TransferBadgeDto) {
    return this.attendeeService.transferBadge(
      Number(id),
      {
        fromBadgeNumber: data.fromBadgeNumber,
        newBadgeFirstName: data.newBadgeFirstName,
        newBadgeLastName: data.newBadgeLastName,
        newBadgeEmail: data.newBadgeEmail ? data.newBadgeEmail : null,
        newBadgeName: data.newBadgeName,
        newBadgeLegalName: data.newBadgeLegalName,
        newBadgePronounsId: data.newBadgePronounsId ?? null,
      },
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, ConventionWriteGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @ApiOkResponse({ type: AttendeeEntity })
  @Put(':id/replaceBadge')
  async replaceBadge(@Param('id') id: string, @Body() data: ReplaceBadgeDto) {
    return this.attendeeService.replaceBadge(
      Number(id),
      {
        toBadgeNumber: data.toBadgeNumber,
        fromBadgeNumber: data.fromBadgeNumber,
      },
      this.ctx,
    );
  }

  // Admin-only: searches every account on the platform, not just this
  // convention's, so it is limited to admins, needs 3+ characters, and returns
  // a short list of id, email, name and username.
  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @ApiOkResponse({
    type: UserSummaryEntity,
    isArray: true,
    description:
      'Accounts to link to an attendee: those whose email or name contains every word of the search (3+ characters), at most 20, by name then email. Empty for a shorter search.',
  })
  @Get(':id/userSearch')
  async searchUsers(@Query('search') search: string) {
    return this.userService.searchUsers(search, this.ctx);
  }

  // Lets an attendee check themselves in at a kiosk. It only sets the checkedIn
  // flag: unlike a QR claim, it links no account, even when the attendee scans
  // their badge's QR code instead of typing its number: the signed-in user is
  // the kiosk. Checking in twice is fine. The badge name is the only attendee
  // detail in the response, for the kiosk's welcome message. It isn't throttled
  // like a QR claim because everyone at a kiosk shares one login.
  @UseGuards(JwtAuthGuard, ConventionKioskGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @HttpCode(200)
  @ApiOkResponse({ type: CheckInEntity, description: 'Attendee checked in.' })
  @ApiNotFoundResponse({
    description:
      'No attendee here has that badge number or QR code, or it is a lost badge.',
  })
  @ApiConflictResponse({
    description: 'The convention is not running right now.',
  })
  @Post(':id/checkIn')
  async checkInAttendee(
    @Param('id', ParseIntPipe) id: number,
    @Body() { badgeNumber, qrCode }: CheckInAttendeeDto,
  ): Promise<CheckInEntity> {
    if (!(await this.conventionService.isRunning(id, this.ctx))) {
      throw new ConflictException(
        "Check-in is closed because this convention isn't running right now.",
      );
    }

    const attendee = qrCode
      ? await this.attendeeService.attendeeBadgeQrLookup(id, qrCode, this.ctx)
      : await this.attendeeService.attendeeBadgeLookup(
          id,
          // The DTO requires it when there is no QR code.
          badgeNumber as string,
          this.ctx,
        );

    if (!attendee) {
      throw new NotFoundException(
        `No attendee matches that ${qrCode ? 'QR code' : 'badge number'}.`,
      );
    }

    await this.attendeeService.updateAttendee(
      { where: { id: attendee.id }, data: { checkedIn: true } },
      this.ctx,
    );

    return { success: true, badgeName: attendee.badgeName };
  }

  // Sets whether an attendee can win Play and Win draws. It has its own
  // route because PUT /attendee/:id rejects this flag.
  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @ApiOkResponse({ type: AttendeeEntity })
  @ApiNotFoundResponse({
    description: 'No attendee with that id at this convention.',
  })
  @Put(':id/attendee/:attendeeId/prizeEligibility')
  async setPrizeEligibility(
    @Param('id') id: string,
    @Param('attendeeId', ParseIntPipe) attendeeId: number,
    @Body() { eligibleForPrizes }: SetPrizeEligibilityDto,
  ) {
    const attendee = await this.attendeeService.attendee(
      { id: attendeeId },
      this.ctx,
    );

    // The guard vouched only for the convention in the path.
    if (!attendee || attendee.conventionId !== Number(id)) {
      throw new NotFoundException('attendee not found');
    }

    return this.attendeeService.updateAttendee(
      { where: { id: attendee.id }, data: { eligibleForPrizes } },
      this.ctx,
    );
  }

  // Brings one attendee up to date from Tabletop.Events. Awaited, unlike the
  // full sync, so the admin hears about a wrong password or a missing badge.
  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'The attendee was synced.' })
  @ApiNotFoundResponse({
    description: 'No attendee with that id at this convention.',
  })
  @ApiConflictResponse({
    description:
      'An import is running, or the badge number or barcode is already taken.',
  })
  @ThrottleExpensive()
  @Post(':id/attendee/:attendeeId/syncTabletopEvents')
  async syncTabletopEventsAttendee(
    @Param('id') id: string,
    @Param('attendeeId', ParseIntPipe) attendeeId: number,
    @Body() userData: ImportAttendeesDto,
  ): Promise<void> {
    await this.conventionService.syncTabletopEventsAttendee(
      userData,
      Number(id),
      attendeeId,
      this.ctx,
    );
  }

  // Links an app account to one of the convention's attendees, or unlinks it.
  // This is the staff counterpart of claiming a badge by QR code, so it is
  // admin-only (PUT /attendee/:id deliberately can't touch the user), and like
  // a claim it grants the user attendee access to the convention. Unlinking
  // leaves the previous user's convention permissions as they are, as badge
  // transfer and replacement do.
  @UseGuards(JwtAuthGuard, ConventionAdminGuard)
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @ApiOkResponse({ type: AttendeeEntity })
  @ApiNotFoundResponse({
    description:
      'No attendee with that id at this convention, or no user with that id.',
  })
  @ApiConflictResponse({
    description: 'The user already holds another badge at this convention.',
  })
  @Put(':id/attendee/:attendeeId/user')
  async linkAttendeeUser(
    @Param('id') id: string,
    @Param('attendeeId', ParseIntPipe) attendeeId: number,
    @Body() body: LinkAttendeeUserDto,
  ) {
    const conventionId = Number(id);

    const attendee = await this.attendeeService.attendee(
      { id: attendeeId },
      this.ctx,
    );

    // The guard vouched for the convention in the path, so an attendee of
    // another convention is reported as missing.
    if (!attendee || attendee.conventionId !== conventionId) {
      throw new NotFoundException('attendee not found');
    }

    if (body.userId === null) {
      return this.attendeeService.updateAttendee(
        {
          where: { id: attendee.id },
          data: { user: { disconnect: true } },
        },
        this.ctx,
      );
    }

    const user = await this.userService.user({ id: body.userId }, this.ctx);

    if (!user) {
      throw new NotFoundException('user not found');
    }

    const existing = await this.attendeeService.getByUserIdAndConvention(
      user.id,
      conventionId,
      this.ctx,
    );

    if (existing && existing.id !== attendee.id) {
      throw new ConflictException(
        `${user.email} is already linked to badge #${existing.badgeNumber} at this convention.`,
      );
    }

    // Link the badge and grant attendee access together, as a QR claim does.
    try {
      return await this.ctx.prisma.$transaction(async (tx) => {
        const txCtx: Context = { prisma: tx as PrismaClient };

        const updated = await this.attendeeService.updateAttendee(
          {
            where: { id: attendee.id },
            data: { user: { connect: { id: user.id } } },
          },
          txCtx,
        );

        await this.userConventionPermissionsService.upsertPermissions(
          user.id,
          conventionId,
          { attendee: true },
          txCtx,
        );

        return updated;
      });
    } catch (ex) {
      // P2002: the user was linked to another badge at this convention since
      // the check above (Attendee @@unique([conventionId, userId])).
      if (
        ex instanceof Prisma.PrismaClientKnownRequestError &&
        ex.code === 'P2002'
      ) {
        throw new ConflictException(
          `${user.email} is already linked to another badge at this convention.`,
        );
      }
      throw ex;
    }
  }
}
