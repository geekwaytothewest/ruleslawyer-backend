import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { CopyService } from '../copy/copy.service';
import { Context } from '../prisma/context';
import { AttendeeService } from '../attendee/attendee.service';
import { Prisma } from '@prisma/client';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import { GameService } from '../game/game.service';

/**
 * Who is submitting a prize entry, and for which convention.
 *
 * - `conventionId`: the convention the caller was authorized for. The checkout
 *   and every player must belong to it.
 * - `attendeeUserId`: set when the caller's only authority is the `attendee`
 *   role. They may then only submit checkouts made on their own badge. Leave it
 *   undefined for staff (admin / librarian / kiosk / org owner / superAdmin).
 */
export interface PrizeEntryScope {
  conventionId: number;
  attendeeUserId?: number;
}

@Injectable()
export class CheckOutService {
  private readonly logger: RuleslawyerLogger = new RuleslawyerLogger(
    CheckOutService.name,
  );
  constructor(
    private readonly copyService: CopyService,
    private readonly attendeeService: AttendeeService,
    private readonly gameService: GameService,
  ) {}

  async getLongestCheckouts(conventionId: number, ctx: Context) {
    try {
      this.logger.log(
        `Getting longest checkouts for conventionId=${conventionId}`,
      );
      return await ctx.prisma.checkOut.findMany({
        // Attendees are per-convention rows, so the borrower scopes a checkout
        // to its convention.
        where: {
          checkIn: null,
          attendee: { conventionId },
        },
        orderBy: {
          checkOut: 'asc',
        },
        take: 10,
        include: {
          attendee: true,
          copy: {
            include: {
              collection: true,
              game: true,
            },
          },
        },
      });
    } catch (ex) {
      this.logger.error(
        `Getting longest checkouts for conventionId=${conventionId}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  async getRecentCheckouts(conventionId: number, ctx: Context) {
    try {
      this.logger.log(
        `Getting recent checkouts for conventionId=${conventionId}`,
      );
      return await ctx.prisma.checkOut.findMany({
        where: {
          checkIn: null,
          attendee: { conventionId },
        },
        orderBy: {
          checkOut: 'desc',
        },
        take: 10,
        include: {
          attendee: true,
          copy: {
            include: {
              collection: true,
              game: true,
            },
          },
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to get recent checkouts for conventionId=${conventionId}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  async getCheckOuts(conId: number, ctx: Context) {
    this.logger.log(`Getting checkouts for conId=${conId}`);
    try {
      return await ctx.prisma.checkOut.findMany({
        where: {
          attendee: { conventionId: conId },
        },
        include: {
          copy: {
            include: {
              collection: true,
              game: true,
            },
          },
          players: {
            include: {
              attendee: true,
            },
          },
        },
      });
    } catch (ex) {
      this.logger.error(`Failed to get checkouts for conId=${conId}, ex=${ex}`);
      return Promise.reject(ex);
    }
  }

  async getCheckOutsByCollectionId(
    conId: number | undefined,
    collId: number,
    ctx: Context,
  ) {
    this.logger.log(`Getting checkouts for conId=${conId}`);
    try {
      return await ctx.prisma.checkOut.findMany({
        include: {
          copy: {
            include: {
              collection: true,
              game: true,
            },
          },
          players: {
            include: {
              attendee: true,
            },
          },
          attendee: {
            include: {
              convention: true,
            },
          },
        },
        where: {
          copy: {
            collectionId: collId,
          },
          attendee: {
            conventionId: conId,
          },
        },
      });
    } catch (ex) {
      this.logger.error(`Failed to get checkouts for conId=${conId}, ex=${ex}`);
      return Promise.reject(ex);
    }
  }

  async checkOut(
    collectionId: number,
    copyBarcode: string,
    conventionId: number,
    attendeeBarcode: string,
    overrideLimit: boolean,
    ctx: Context,
    user: any,
  ) {
    try {
      this.logger.log(
        `Checking out copy with collectionId=${collectionId}, copyBarcode=${copyBarcode}, conventionId=${conventionId}, attendeeBarcode=${attendeeBarcode}, overrideLimit=${overrideLimit}`,
      );
      const copy = await this.copyService.copyWithCheckouts(
        {
          collectionId_barcode: {
            collectionId: collectionId,
            barcode: copyBarcode,
          },
        },
        ctx,
      );

      if (!copy) {
        this.logger.error(
          `Copy not found with collectionId=${collectionId}, copyBarcode=${copyBarcode}`,
        );
        return Promise.reject(new NotFoundException('copy not found'));
      }

      if (copy.checkOuts.filter((co) => !co.checkIn).length > 0) {
        this.logger.error(
          `Copy already checked out with collectionId=${collectionId}, copyBarcode=${copyBarcode}`,
        );
        return Promise.reject(new ConflictException('already checked out'));
      }

      this.logger.log(
        `Getting attendee with checkouts with conventionId=${conventionId}, attendeeBarcode=${attendeeBarcode}`,
      );
      const attendee = await this.attendeeService.attendeeWithCheckouts(
        {
          conventionId_barcode: {
            conventionId: conventionId,
            barcode: attendeeBarcode,
          },
        },
        ctx,
      );

      if (!attendee) {
        this.logger.error(
          `Attendee not found with conventionId=${conventionId}, attendeeBarcode=${attendeeBarcode}`,
        );
        return Promise.reject(new NotFoundException('attendee not found'));
      }

      const attendeeCheckouts = attendee.checkOuts.filter((co) => !co.checkIn);

      let checkoutString = '';

      if (attendeeCheckouts.length > 0 && !overrideLimit) {
        if (attendeeCheckouts[0].copyId) {
          const checkoutCopy = await this.copyService.copy(
            { id: attendeeCheckouts[0].copyId },
            ctx,
          );

          const game = await this.gameService.game(
            { id: checkoutCopy?.gameId },
            ctx,
            user,
          );

          checkoutString = `Game: ${game?.name}, Barcode: ${checkoutCopy?.barcodeLabel}`;
        }

        this.logger.error(
          `Attendee with conventionId=${conventionId}, attendeeBarcode=${attendeeBarcode} already has a game checked out. ${checkoutString}`,
        );
        return Promise.reject(
          new ConflictException(
            `attendee already has a game checked out. ${checkoutString}`,
          ),
        );
      }

      return await ctx.prisma.checkOut.create({
        data: {
          copyId: copy.id,
          checkOut: new Date(),
          attendeeId: attendee.id,
          submitted: !copy.collection.allowWinning,
        },
      });
    } catch (ex) {
      this.logger.error(
        `Error checking out copy with collectionId=${collectionId}, copyBarcode=${copyBarcode}, conventionId=${conventionId}, attendeeBarcode=${attendeeBarcode}, overrideLimit=${overrideLimit}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  async checkIn(collectionId: number, copyBarcode: string, ctx: Context) {
    try {
      this.logger.log(
        `Checking in copy with collectionId=${collectionId}, copyBarcode=${copyBarcode}`,
      );
      this.logger.log(
        `Getting copy with collectionId=${collectionId}, copyBarcode=${copyBarcode}`,
      );
      const copy = await this.copyService.copyWithCheckouts(
        {
          collectionId_barcode: {
            collectionId: Number(collectionId),
            barcode: copyBarcode,
          },
        },
        ctx,
      );

      if (!copy) {
        this.logger.error(
          `Copy not found with collectionId=${collectionId}, copyBarcode=${copyBarcode}`,
        );
        return Promise.reject(new NotFoundException('copy not found'));
      }
      this.logger.log(
        `Copy found with collectionId=${collectionId}, copyBarcode=${copyBarcode}, copyId=${copy.id}`,
      );

      const checkOuts = copy.checkOuts.filter((co) => !co.checkIn);

      if (checkOuts.length === 0) {
        this.logger.error(
          `Copy is already checked in with collectionId=${collectionId}, copyBarcode=${copyBarcode}, copyId=${copy.id}`,
        );
        return Promise.reject(new ConflictException('already checked in'));
      }

      const checkOut = checkOuts[0];

      this.logger.log(
        `Checking in copy with collectionId=${collectionId}, copyBarcode=${copyBarcode}, copyId=${copy.id}`,
      );
      return await ctx.prisma.checkOut.update({
        where: {
          id: checkOut.id,
        },
        data: {
          checkIn: new Date(),
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to check in copy with collectionId=${collectionId}, copyBarcode=${copyBarcode}`,
      );
      return Promise.reject(ex);
    }
  }

  async submitPrizeEntry(
    checkOutId: number,
    players: Prisma.PlayerCreateManyInput[],
    ctx: Context,
    scope: PrizeEntryScope,
  ) {
    try {
      checkOutId = Number(checkOutId);
      this.logger.log(`Submitting prize entry for checkoutId=${checkOutId}`);
      await this.validatePrizeEntry(checkOutId, players, ctx, scope, 'submit');

      // Claim the checkout and create the players atomically. The conditional
      // updateMany is a compare-and-set on `submitted`, so two concurrent
      // submissions can't both pass the check above and double the entries;
      // if creating players fails, the claim rolls back and the play can be
      // resubmitted.
      return await ctx.prisma.$transaction(async (tx) => {
        this.logger.log(`Claiming checkout with checkoutId=${checkOutId}`);
        const claimed = await tx.checkOut.updateMany({
          where: { id: checkOutId, submitted: false },
          data: { submitted: true },
        });
        if (claimed.count !== 1) {
          this.logger.error(
            `Play with checkoutId=${checkOutId} was submitted concurrently`,
          );
          return Promise.reject(new ConflictException('already submitted'));
        }

        await this.createPlayers(checkOutId, players, tx);

        return await tx.checkOut.findUnique({ where: { id: checkOutId } });
      });
    } catch (ex) {
      this.logger.error(
        `Failed to submit prize entry for checkoutId=${checkOutId}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  /**
   * Replace the players of a play that was already submitted, under the same
   * rules as submitPrizeEntry. The checkout stays submitted; its old players
   * (and so their prize-draw tickets and ratings) are replaced as a whole.
   */
  async editPrizeEntry(
    checkOutId: number,
    players: Prisma.PlayerCreateManyInput[],
    ctx: Context,
    scope: PrizeEntryScope,
  ) {
    try {
      checkOutId = Number(checkOutId);
      this.logger.log(`Editing prize entry for checkoutId=${checkOutId}`);
      await this.validatePrizeEntry(checkOutId, players, ctx, scope, 'edit');

      // Swap the players atomically. The no-op update locks the checkout's row
      // first, so concurrent edits run one after another: otherwise their
      // deletes and creates could interleave, leaving both sets of players or
      // colliding on (checkOutId, attendeeId). It also confirms the play is
      // still submitted. If creating players fails, the old ones come back.
      return await ctx.prisma.$transaction(async (tx) => {
        this.logger.log(`Locking checkout with checkoutId=${checkOutId}`);
        const locked = await tx.checkOut.updateMany({
          where: { id: checkOutId, submitted: true },
          data: { submitted: true },
        });
        if (locked.count !== 1) {
          this.logger.error(
            `Play with checkoutId=${checkOutId} is no longer submitted`,
          );
          return Promise.reject(new ConflictException('no play to edit'));
        }

        this.logger.log(`Removing players for checkoutId=${checkOutId}`);
        await tx.player.deleteMany({ where: { checkOutId: checkOutId } });
        await this.createPlayers(checkOutId, players, tx);

        return await tx.checkOut.findUnique({ where: { id: checkOutId } });
      });
    } catch (ex) {
      this.logger.error(
        `Failed to edit prize entry for checkoutId=${checkOutId}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  // Check a prize entry before it is saved. The checkout must belong to the
  // scope's convention (and, for attendee-only callers, to them), Play and Win
  // must still be open there, and the checkout must be checked in; to submit,
  // it must not be submitted yet, and to edit, it must already have a play. The players must be 1 to maxPlayers + 1 distinct
  // attendees of the convention, rated at most 5. Sets each player's
  // checkOutId. Rejects with the reason otherwise.
  private async validatePrizeEntry(
    checkOutId: number,
    players: Prisma.PlayerCreateManyInput[],
    ctx: Context,
    scope: PrizeEntryScope,
    action: 'submit' | 'edit',
  ) {
    this.logger.log(`Getting checkout with checkoutId=${checkOutId}`);
    const checkOut = await ctx.prisma.checkOut.findUnique({
      where: {
        id: checkOutId,
      },
      include: {
        attendee: {
          include: { convention: { select: { playAndWinOpen: true } } },
        },
        copy: {
          include: {
            game: true,
          },
        },
        _count: { select: { players: true } },
      },
    });

    // The checkout must belong to the convention the caller was authorized
    // for; otherwise any checkout id in any convention/org could be targeted.
    if (
      !checkOut ||
      checkOut.attendee?.conventionId !== Number(scope.conventionId)
    ) {
      this.logger.error(
        `Checkout ${checkOutId} not found in conventionId=${scope.conventionId}`,
      );
      return Promise.reject(new NotFoundException('checkout not found'));
    }

    // Attendee-only callers may only submit plays for their own checkouts.
    if (
      scope.attendeeUserId !== undefined &&
      checkOut.attendee.userId !== scope.attendeeUserId
    ) {
      this.logger.error(
        `User ${scope.attendeeUserId} attempted to ${action} checkoutId=${checkOutId} belonging to attendeeId=${checkOut.attendeeId}`,
      );
      return Promise.reject(new ForbiddenException('not your checkout'));
    }

    // Closing Play and Win cuts off entries and edits for everyone, staff
    // included; reopening it allows a late fix.
    if (!checkOut.attendee.convention.playAndWinOpen) {
      this.logger.error(
        `Attempt to ${action} play with checkoutId=${checkOutId} while Play and Win is closed for conventionId=${scope.conventionId}`,
      );
      return Promise.reject(new ConflictException('play and win closed'));
    }

    if (!checkOut.checkIn) {
      this.logger.error(`Play with checkoutId=${checkOutId} is not checked in`);
      return Promise.reject(new ConflictException('not checked in'));
    }

    if (action === 'submit' && checkOut.submitted) {
      this.logger.error(
        `Play with checkoutId=${checkOutId} is already submitted`,
      );
      return Promise.reject(new ConflictException('already submitted'));
    }

    // A checkout outside Play and Win when it was made is created submitted with
    // no players, so being submitted alone doesn't mean there is a play.
    if (action === 'edit' && !(checkOut.submitted && checkOut._count.players)) {
      this.logger.error(
        `Play with checkoutId=${checkOutId} has no play to edit`,
      );
      return Promise.reject(new ConflictException('no play to edit'));
    }

    if (!players.length) {
      this.logger.error(
        `Attempt to ${action} play with checkoutId=${checkOutId} with no players`,
      );
      return Promise.reject(new BadRequestException('no players'));
    }

    if (players.length > (checkOut.copy?.game.maxPlayers ?? 4) + 1) {
      this.logger.error(
        `Attempt to ${action} play with more players than maxPlayers + 1`,
      );
      return Promise.reject(new BadRequestException('too many players'));
    }

    for (const p of players) {
      p.checkOutId = checkOutId;

      if (p.rating && p.rating > 5) {
        this.logger.error(
          `Attempt to ${action} play with checkoutId=${checkOutId} with invalid rating=${p.rating}`,
        );
        return Promise.reject(new BadRequestException('invalid rating'));
      }
    }

    // Each Player row is a prize-draw ticket, so one attendee may appear at
    // most once per play.
    const attendeeIds = players.map((p) => Number(p.attendeeId));
    if (new Set(attendeeIds).size !== attendeeIds.length) {
      this.logger.error(
        `Attempt to ${action} play with checkoutId=${checkOutId} with duplicate players`,
      );
      return Promise.reject(new BadRequestException('duplicate player'));
    }

    // Every player must be an attendee of this convention: the Play and Win picker
    // keys players by badge number, which is only unique per convention.
    const validPlayers = await ctx.prisma.attendee.count({
      where: {
        id: { in: attendeeIds },
        conventionId: Number(scope.conventionId),
      },
    });
    if (validPlayers !== attendeeIds.length) {
      this.logger.error(
        `Attempt to ${action} play with checkoutId=${checkOutId} with players outside conventionId=${scope.conventionId}`,
      );
      return Promise.reject(
        new BadRequestException('player not in convention'),
      );
    }
  }

  // Create a play's players inside the caller's transaction.
  private async createPlayers(
    checkOutId: number,
    players: Prisma.PlayerCreateManyInput[],
    tx: Prisma.TransactionClient,
  ) {
    try {
      this.logger.log(
        `Creating players for checkoutId=${checkOutId} with ${players?.length} players`,
      );
      await tx.player.createMany({
        data: [...players],
      });
    } catch {
      this.logger.error(
        `Failed to create players for checkoutId=${checkOutId} with ${players?.length} players`,
      );
      return Promise.reject(
        new InternalServerErrorException('failed creating players'),
      );
    }
  }

  async getAttendeePrizeEntries(
    attendeeBadgeNumber: string,
    ctx: Context,
    scope: PrizeEntryScope,
  ) {
    try {
      this.logger.log(
        `Getting attendee prize entries with attendeeBadgeNumber=${attendeeBadgeNumber}, conventionId=${scope.conventionId}`,
      );
      return await ctx.prisma.checkOut.findMany({
        include: {
          attendee: true,
          copy: {
            include: {
              collection: true,
              game: true,
            },
          },
        },
        where: {
          AND: [
            {
              // Badge numbers are only unique per convention, and attendee-only
              // callers may only list their own badge's checkouts.
              // Nothing can be entered once Play and Win is closed.
              attendee: {
                badgeNumber: attendeeBadgeNumber,
                conventionId: Number(scope.conventionId),
                convention: { playAndWinOpen: true },
                ...(scope.attendeeUserId !== undefined && {
                  userId: scope.attendeeUserId,
                }),
              },
            },
            {
              copy: {
                collection: {
                  allowWinning: true,
                },
              },
            },
            {
              checkIn: {
                not: null,
              },
            },
            {
              submitted: false,
            },
          ],
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to get attendee prize entries with attendeeBadgeNumber=${attendeeBadgeNumber}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }
}
