import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { SubmitPlayDto } from '../../controllers/user/dto/submit-play.dto';
import {
  assertPlayEnterable,
  playEntryInclude,
  playersOf,
} from '../../utils/play-entry';
import { AttendeeService } from '../attendee/attendee.service';
import { CheckOutService } from '../check-out/check-out.service';
import { Context } from '../prisma/context';

/**
 * The Play and Win kiosk at a convention, where attendees enter plays by badge
 * number. The signed-in user is the kiosk, so everything is limited to its
 * convention rather than to the user's own badges.
 */
@Injectable()
export class PlayAndWinService {
  constructor(
    private readonly attendeeService: AttendeeService,
    private readonly checkOutService: CheckOutService,
  ) {}

  /** The badge, and its checkouts that are ready for a play to be entered. */
  async checkOuts(conventionId: number, badgeNumber: string, ctx: Context) {
    const attendee = await this.attendeeService.attendeeBadgeLookup(
      conventionId,
      badgeNumber,
      ctx,
    );
    if (!attendee) {
      throw new NotFoundException('attendee not found');
    }

    const convention = await ctx.prisma.convention.findUniqueOrThrow({
      where: { id: conventionId },
      select: { playAndWinOpen: true },
    });
    if (!convention.playAndWinOpen) {
      throw new ConflictException('play and win closed');
    }

    const checkOuts = await ctx.prisma.checkOut.findMany({
      where: {
        attendeeId: attendee.id,
        checkIn: { not: null },
        submitted: false,
        copy: { collection: { allowWinning: true } },
      },
      include: { copy: playEntryInclude.copy },
      orderBy: { checkOut: 'desc' },
    });

    // The full attendee row has private details, so only these are returned.
    const { id, badgeName } = attendee;
    return { attendee: { id, badgeName, badgeNumber }, checkOuts };
  }

  /** A checkout at the convention, with what is needed to enter its play. */
  async playEntry(conventionId: number, checkOutId: number, ctx: Context) {
    const checkOut = await ctx.prisma.checkOut.findFirst({
      where: { id: checkOutId, attendee: { conventionId } },
      include: playEntryInclude,
    });
    if (!checkOut) {
      throw new NotFoundException('checkout not found');
    }
    return checkOut;
  }

  /** Attendees to add as players, by badge number or name. */
  async searchPlayers(
    conventionId: number,
    checkOutId: number,
    search: string,
    ctx: Context,
  ) {
    assertPlayEnterable(await this.playEntry(conventionId, checkOutId, ctx));
    return await this.attendeeService.searchPlayers(conventionId, search, ctx);
  }

  /** People the badge has played with at the convention, to add as players. */
  async previousPlayers(
    conventionId: number,
    checkOutId: number,
    ctx: Context,
  ) {
    const checkOut = await this.playEntry(conventionId, checkOutId, ctx);
    assertPlayEnterable(checkOut);
    return await this.attendeeService.previousPlayers(
      conventionId,
      null,
      checkOut.attendee.id,
      ctx,
    );
  }

  /**
   * Enter a play. submitPrizeEntry enforces the rest of the rules, including
   * that a checkout is only submitted once.
   */
  async submitPlay(
    conventionId: number,
    checkOutId: number,
    body: SubmitPlayDto,
    ctx: Context,
  ) {
    assertPlayEnterable(await this.playEntry(conventionId, checkOutId, ctx));
    return await this.checkOutService.submitPrizeEntry(
      checkOutId,
      playersOf(checkOutId, body),
      ctx,
      { conventionId },
    );
  }
}
