import {
  Body,
  ConflictException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  UseGuards,
  UsePipes,
  ValidationPipe,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiConflictResponse,
} from '@nestjs/swagger';
import { UserService } from '../../services/user/user.service';
import { User as UserModel } from '@prisma/client';
import { UserEntity } from '../../common/entities/user.entity';
import { AttendeeWithConventionEntity } from '../../common/entities/attendee-with-convention.entity';
import { CheckOutsAndPlaysEntity } from '../../common/entities/check-outs-and-plays.entity';
import { PrizeEntity } from '../../common/entities/prize.entity';
import {
  PlayEntryCheckOutEntity,
  PlayerSearchAttendeeEntity,
  PlayerSearchResultEntity,
} from '../../common/entities/play-entry.entity';
import { CheckOutEntity } from '../../common/entities/check-out.entity';
import { SubmitPlayDto } from './dto/submit-play.dto';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { UserGuard } from '../../guards/user/user.guard';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { AttendeeService } from '../../services/attendee/attendee.service';
import { CheckOutService } from '../../services/check-out/check-out.service';

// Players can be entered for a checkout's play, first or as an edit, only
// for a copy in a Play & Win collection, only while Play & Win is open at its
// convention, and only once it is checked in. A checkout outside Play & Win
// when it was made is created submitted with no players: it has no play to
// enter or edit, even if its collection has joined Play & Win since.
// allowCheckedOut skips the check-in rule, for filling out a play early.
function assertPlayEnterable(
  checkOut: PlayEntryCheckOutEntity,
  { allowCheckedOut = false } = {},
) {
  if (!checkOut.copy?.collection.allowWinning) {
    throw new ConflictException('not a play and win game');
  }
  if (!checkOut.attendee.convention.playAndWinOpen) {
    throw new ConflictException('play and win closed');
  }
  if (!allowCheckedOut && !checkOut.checkIn) {
    throw new ConflictException('not checked in');
  }
  if (checkOut.submitted && !checkOut.players.length) {
    throw new ConflictException('not a play and win game');
  }
}

// The players of a play, as submitPrizeEntry and editPrizeEntry take them.
function playersOf(checkOutId: number, body: SubmitPlayDto) {
  return body.players.map((p) => ({
    checkOutId: checkOutId,
    attendeeId: p.attendeeId,
    rating: p.rating ?? null,
    wantToWin: p.wantToWin,
  }));
}

@ApiTags('users')
@ApiBearerAuth('jwt')
@Controller()
export class UserController {
  ctx: Context;

  constructor(
    private readonly userService: UserService,
    private readonly attendeeService: AttendeeService,
    private readonly checkOutService: CheckOutService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({ type: UserEntity })
  @Get(':id')
  async getUserById(@Param('id') id: string): Promise<UserEntity> {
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
      "The user's checkouts (newest first, with copy and game) and plays (newest first, with convention, game, and the badge names of who checked it out and every player) across all of their badges; both lists are empty if they have none.",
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

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: PrizeEntity,
    isArray: true,
    description:
      "The copies the user's badges have won in certified draws, most recently certified first, each with its game, collection and convention; empty if there are none. Wins in a draw that isn't certified are never included.",
  })
  @ApiNotFoundResponse({ description: 'No user with that id or email.' })
  @Get(':id/prizes')
  async getPrizes(@Param('id') id: string): Promise<PrizeEntity[]> {
    const user = await this.findUser(id);
    return this.userService.getPrizes(user.id, this.ctx);
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: PlayEntryCheckOutEntity,
    description:
      "One of the user's checkouts, for entering a play: its copy, game and collection (allowWinning says whether it counts toward Play & Win), and the user's badge on it with its convention.",
  })
  @ApiNotFoundResponse({
    description:
      'No user with that id or email, or no checkout with that id on one of their badges.',
  })
  @Get(':id/play/:checkOutId')
  async getPlayEntry(
    @Param('id') id: string,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
  ): Promise<PlayEntryCheckOutEntity> {
    const user = await this.findUser(id);
    return this.findPlayEntry(user.id, checkOutId);
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: PlayerSearchResultEntity,
    description:
      "Attendees of the checkout's convention to add as players, entering or editing its play: an exact badge number, or names whose words start with the search's words (3+ characters). tooBroad, with no attendees, when too many match.",
  })
  @ApiNotFoundResponse({
    description:
      'No user with that id or email, or no checkout with that id on one of their badges.',
  })
  @ApiConflictResponse({
    description:
      'The checkout cannot take players: not a Play & Win game, or Play & Win is closed at its convention.',
  })
  @Get(':id/play/:checkOutId/attendees')
  async searchPlayers(
    @Param('id') id: string,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
    @Query('search') search: string,
  ): Promise<PlayerSearchResultEntity> {
    const user = await this.findUser(id);
    const checkOut = await this.findPlayEntry(user.id, checkOutId);
    // Searching is only for entering or editing a play, so a checkout that
    // can't take players doesn't open its convention's attendee list. One still
    // out can: its play may be filled out before check-in, just not submitted.
    assertPlayEnterable(checkOut, { allowCheckedOut: true });

    return this.attendeeService.searchPlayers(
      checkOut.attendee.conventionId,
      search,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: PlayerSearchAttendeeEntity,
    isArray: true,
    description:
      "People the user has played with at the checkout's convention, to add as players: attendees on any play there that the user was in or checked out, most plays together first. The checkout's own badge is left out.",
  })
  @ApiNotFoundResponse({
    description:
      'No user with that id or email, or no checkout with that id on one of their badges.',
  })
  @ApiConflictResponse({
    description:
      'The checkout cannot take players: not a Play & Win game, or Play & Win is closed at its convention.',
  })
  @Get(':id/play/:checkOutId/previous-players')
  async previousPlayers(
    @Param('id') id: string,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
  ): Promise<PlayerSearchAttendeeEntity[]> {
    const user = await this.findUser(id);
    const checkOut = await this.findPlayEntry(user.id, checkOutId);
    // Like searching, this is only for entering a play, which can be filled
    // out before check-in.
    assertPlayEnterable(checkOut, { allowCheckedOut: true });

    return this.attendeeService.previousPlayers(
      checkOut.attendee.conventionId,
      user.id,
      checkOut.attendee.id,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({
    type: CheckOutEntity,
    description: 'The checkout, now submitted.',
  })
  @ApiNotFoundResponse({
    description:
      'No user with that id or email, or no checkout with that id on one of their badges.',
  })
  @ApiConflictResponse({
    description:
      'The checkout cannot take a play: not a Play & Win game, Play & Win is closed at its convention, not checked in, or already submitted.',
  })
  @Post(':id/play/:checkOutId')
  async submitPlay(
    @Param('id') id: string,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
    @Body() body: SubmitPlayDto,
  ) {
    const user = await this.findUser(id);
    const checkOut = await this.findPlayEntry(user.id, checkOutId);
    assertPlayEnterable(checkOut);
    if (checkOut.submitted) {
      throw new ConflictException('already submitted');
    }

    // submitPrizeEntry enforces the rest: ownership (again), the player limit,
    // ratings, no duplicate players, every player at this convention, and a
    // single submission even under concurrent requests.
    return this.checkOutService.submitPrizeEntry(
      checkOut.id,
      playersOf(checkOut.id, body),
      this.ctx,
      {
        conventionId: checkOut.attendee.conventionId,
        attendeeUserId: user.id,
      },
    );
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({
    type: CheckOutEntity,
    description:
      'The checkout, still submitted, with its players replaced by these.',
  })
  @ApiNotFoundResponse({
    description:
      'No user with that id or email, or no checkout with that id on one of their badges.',
  })
  @ApiConflictResponse({
    description:
      'The checkout has no play to edit: not a Play & Win game, Play & Win is closed at its convention, not checked in, or not submitted yet.',
  })
  @Put(':id/play/:checkOutId')
  async editPlay(
    @Param('id') id: string,
    @Param('checkOutId', ParseIntPipe) checkOutId: number,
    @Body() body: SubmitPlayDto,
  ) {
    const user = await this.findUser(id);
    const checkOut = await this.findPlayEntry(user.id, checkOutId);
    assertPlayEnterable(checkOut);
    if (!checkOut.submitted) {
      throw new ConflictException('no play to edit');
    }

    // editPrizeEntry enforces the same rules as submitting, and swaps the
    // players atomically even under concurrent edits.
    return this.checkOutService.editPrizeEntry(
      checkOut.id,
      playersOf(checkOut.id, body),
      this.ctx,
      {
        conventionId: checkOut.attendee.conventionId,
        attendeeUserId: user.id,
      },
    );
  }

  // The user named by :id, a numeric id or an email. UserGuard has already
  // turned "me" into the signed-in user's id.
  private async findUser(id: string): Promise<UserModel> {
    const user = await this.userService.user(
      isNaN(Number(id)) ? { email: String(id) } : { id: Number(id) },
      this.ctx,
    );

    if (!user) {
      throw new NotFoundException();
    }

    return user;
  }

  // The user's own checkout, or NotFound: another user's checkout is reported
  // the same as a missing one.
  private async findPlayEntry(
    userId: number,
    checkOutId: number,
  ): Promise<PlayEntryCheckOutEntity> {
    const checkOut = await this.userService.getPlayEntry(
      userId,
      checkOutId,
      this.ctx,
    );

    if (!checkOut) {
      throw new NotFoundException('checkout not found');
    }

    return checkOut;
  }
}
