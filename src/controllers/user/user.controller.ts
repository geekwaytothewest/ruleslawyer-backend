import {
  Controller,
  Get,
  Param,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiNotFoundResponse,
} from '@nestjs/swagger';
import { UserService } from '../../services/user/user.service';
import { User as UserModel } from '@prisma/client';
import { UserEntity } from '../../common/entities/user.entity';
import { AttendeeWithConventionEntity } from '../../common/entities/attendee-with-convention.entity';
import { CheckOutsAndPlaysEntity } from '../../common/entities/check-outs-and-plays.entity';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { UserGuard } from '../../guards/user/user.guard';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { AttendeeService } from '../../services/attendee/attendee.service';

@ApiTags('users')
@ApiBearerAuth('jwt')
@Controller()
export class UserController {
  ctx: Context;

  constructor(
    private readonly userService: UserService,
    private readonly attendeeService: AttendeeService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({ type: UserEntity })
  @Get(':id')
  async getUserById(@Param('id') id: string): Promise<UserModel | null> {
    let user: UserModel | null;

    if (!isNaN(Number(id))) {
      user = await this.userService.user(
        {
          id: Number(id),
        },
        this.ctx,
      );
    } else {
      user = await this.userService.user(
        {
          email: String(id),
        },
        this.ctx,
      );
    }

    if (!user) {
      return Promise.reject(new NotFoundException());
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      username: user.username,
      superAdmin: user.superAdmin,
      pronounsId: user.pronounsId,
    };
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: AttendeeWithConventionEntity,
    isArray: true,
    description:
      "The user's badges (attendee records) across all conventions, most recent convention first, each with its convention's id and name and its pronouns; empty if none are linked.",
  })
  @ApiNotFoundResponse({ description: 'No user with that id or email.' })
  @Get(':id/badges')
  async getBadgesById(
    @Param('id') id: string,
  ): Promise<AttendeeWithConventionEntity[]> {
    let user: UserModel | null;

    if (!isNaN(Number(id))) {
      user = await this.userService.user(
        {
          id: Number(id),
        },
        this.ctx,
      );
    } else {
      user = await this.userService.user(
        {
          email: String(id),
        },
        this.ctx,
      );
    }

    if (!user) {
      return Promise.reject(new NotFoundException());
    }

    return await this.attendeeService.getByUserId(user.id, this.ctx);
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: CheckOutsAndPlaysEntity,
    description:
      "The user's checkouts (newest first, with copy and game) and plays (newest first, with convention, game and every player's badge name) across all of their badges; both lists are empty if they have none.",
  })
  @ApiNotFoundResponse({ description: 'No user with that id or email.' })
  @Get(':id/checkOutsAndPlays')
  async getPlays(@Param('id') id: string): Promise<CheckOutsAndPlaysEntity> {
    let user: UserModel | null;

    if (!isNaN(Number(id))) {
      user = await this.userService.user(
        {
          id: Number(id),
        },
        this.ctx,
      );
    } else {
      user = await this.userService.user(
        {
          email: String(id),
        },
        this.ctx,
      );
    }

    if (!user) {
      return Promise.reject(new NotFoundException());
    }

    return this.userService.getCheckOutsAndPlays(user.id, this.ctx);
  }
}
