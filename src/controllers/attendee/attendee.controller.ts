import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { Attendee as AttendeeModel, Prisma } from '@prisma/client';
import { UserEntity } from '../../common/entities/user.entity';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { AttendeeGuard } from '../../guards/attendee/attendee.guard';
import { AttendeeWriteGuard } from '../../guards/attendee/attendee-write.guard';
import { AttendeeEntity } from '../../common/entities/attendee.entity';
import { PronounsEntity } from '../../common/entities/pronouns.entity';
import { UpdateAttendeeDto } from './dto/update-attendee.dto';

@ApiTags('users')
@ApiBearerAuth('jwt')
@Controller()
export class AttendeeController {
  ctx: Context;

  constructor(
    private readonly attendeeService: AttendeeService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @UseGuards(JwtAuthGuard, AttendeeGuard)
  @ApiOkResponse({ type: UserEntity })
  @Get(':id')
  async getAttendeeById(
    @Param('id') id: string,
  ): Promise<Partial<AttendeeModel> | null> {
    const attendee = await this.attendeeService.attendee(
      {
        id: Number(id),
      },
      this.ctx,
    );
    if (!attendee) return null;

    // Whoever has the code can claim the badge, and nothing here needs it.
    return { ...attendee, registrationCode: undefined };
  }

  @UseGuards(JwtAuthGuard, AttendeeWriteGuard)
  // Reject (not just strip) unknown properties, so a nested Prisma write such
  // as `copies: { connect }` fails loudly instead of being silently ignored.
  @UsePipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  )
  @ApiOkResponse({ type: AttendeeEntity })
  @Put(':id')
  async updateAttendee(
    @Param('id') id: string,
    @Body() data: UpdateAttendeeDto,
  ): Promise<AttendeeModel | null> {
    // Map field by field rather than passing the DTO through, so nothing
    // beyond these scalars can ever reach Prisma from this route.
    const update: Prisma.AttendeeUpdateInput = {
      badgeName: data.badgeName,
      badgeFirstName: data.badgeFirstName,
      badgeLastName: data.badgeLastName,
      legalName: data.legalName,
      badgeNumber: data.badgeNumber,
      barcode: data.barcode,
      email: data.email === '' ? null : data.email,
      checkedIn: data.checkedIn,
    };

    // The id stays, so a full sync knows to skip them. See syncAttendee.
    if (data.disconnectTte) {
      update.tteBadgeNumber = null;
    }

    if (data.pronounsId !== undefined) {
      update.pronouns =
        data.pronounsId === null
          ? { disconnect: true }
          : { connect: { id: data.pronounsId } };
    }

    return this.attendeeService.updateAttendee(
      {
        where: {
          id: Number(id),
        },
        data: update,
      },
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard)
  @ApiOkResponse({ type: PronounsEntity, isArray: true })
  @Get('pronouns')
  async getPronouns() {
    return this.attendeeService.getPronouns(this.ctx);
  }
}
