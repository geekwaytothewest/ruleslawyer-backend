import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DrawType, Prisma } from '@prisma/client';
import { Context } from '../prisma/context';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import {
  DrawCopy,
  DrawPlay,
  pickDoorPrizeWinners,
  pickWinners,
} from './pick-winners';

export type DrawScope = { conventionId: number; collectionId: number };

export type DrawOptions = {
  /** PLAY_AND_WIN if omitted. */
  type?: DrawType;
  /** PLAY_AND_WIN only: shortest and longest play that counts, in minutes. */
  minDuration?: number;
  maxDuration?: number;
  /** DOOR_PRIZES only: enter just geek guides rather than everyone checked in. */
  geekGuidesOnly?: boolean;
  /**
   * DOOR_PRIZES only: leave out attendees who have won a door prize from
   * another collection at the convention. Those draws have to be certified
   * first, so that who has won is settled.
   */
  onePerConvention?: boolean;
};

const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

const drawInclude = {
  drawnBy: { select: { id: true, name: true } },
  certifiedBy: { select: { id: true, name: true } },
  wins: {
    include: {
      copy: {
        select: {
          id: true,
          barcodeLabel: true,
          game: { select: { id: true, name: true } },
        },
      },
      attendee: {
        select: {
          id: true,
          badgeName: true,
          badgeLastName: true,
          badgeNumber: true,
        },
      },
      checkOut: { select: { id: true, checkOut: true, checkIn: true } },
    },
    orderBy: { copy: { game: { name: 'asc' } } },
  },
} satisfies Prisma.DrawInclude;

@Injectable()
export class DrawService {
  private readonly logger = new RuleslawyerLogger(DrawService.name);

  /**
   * What a draw would work with, so problems show up before running one. It
   * picks nobody.
   */
  async summary(scope: DrawScope, options: DrawOptions, ctx: Context) {
    const { type, geekGuidesOnly, onePerConvention } =
      this.checkOptions(options);
    const collection = await this.findCollection(scope, ctx.prisma);
    const { copies, previousWinnerIds } = await this.loadCopies(
      scope,
      ctx.prisma,
    );
    const won = new Set(previousWinnerIds);

    if (type === DrawType.DOOR_PRIZES) {
      const badges = await this.loadBadges(
        scope,
        { geekGuidesOnly, onePerConvention },
        ctx.prisma,
      );

      return {
        allowWinning: collection.allowWinning,
        playAndWinOpen: collection.playAndWinOpen,
        copies: copies.length,
        plays: 0,
        eligiblePlayers: badges.filter((id) => !won.has(id)).length,
        // Any badge can win any copy, so there is nothing to say per game.
        games: [],
        uncertifiedDoorPrizes: await this.uncertifiedDoorPrizes(
          scope,
          ctx.prisma,
        ),
      };
    }

    const plays = await this.loadPlays(scope, options, ctx.prisma);

    const games = new Map<
      number,
      { name: string; copies: number; plays: number; players: Set<number> }
    >();
    for (const copy of copies) {
      const game = games.get(copy.gameId) ?? {
        name: copy.game.name,
        copies: 0,
        plays: 0,
        players: new Set<number>(),
      };
      game.copies++;
      games.set(copy.gameId, game);
    }

    const everyone = new Set<number>();
    for (const play of plays) {
      const game = games.get(play.gameId);
      const eligible = play.attendeeIds.filter((id) => !won.has(id));
      if (!game || eligible.length === 0) {
        continue;
      }
      game.plays++;
      for (const id of eligible) {
        game.players.add(id);
        everyone.add(id);
      }
    }

    const rows = [...games.entries()]
      .map(([gameId, game]) => ({
        gameId,
        name: game.name,
        copies: game.copies,
        plays: game.plays,
        eligiblePlayers: game.players.size,
        tooFewPlayers: game.players.size < game.copies,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      allowWinning: collection.allowWinning,
      playAndWinOpen: collection.playAndWinOpen,
      copies: copies.length,
      plays: rows.reduce((total, game) => total + game.plays, 0),
      eligiblePlayers: everyone.size,
      games: rows,
      uncertifiedDoorPrizes: [],
    };
  }

  /** Every draw for the collection, newest first, including voided ones. */
  async draws(scope: DrawScope, ctx: Context) {
    await this.findCollection(scope, ctx.prisma);

    return await ctx.prisma.draw.findMany({
      where: scope,
      include: drawInclude,
      orderBy: { id: 'desc' },
    });
  }

  /** Run the collection's first draw. */
  async draw(
    scope: DrawScope,
    options: DrawOptions,
    userId: number,
    ctx: Context,
  ) {
    return await this.runDraw(scope, options, userId, undefined, ctx);
  }

  /** Void the collection's uncertified draw and run a new one from scratch. */
  async redraw(
    scope: DrawScope,
    replaces: { drawId: number; reason: string },
    options: DrawOptions,
    userId: number,
    ctx: Context,
  ) {
    return await this.runDraw(scope, options, userId, replaces, ctx);
  }

  /**
   * Make a draw final: award its copies to their winners. No draw can be run
   * for the collection after this.
   */
  async certify(
    scope: DrawScope,
    drawId: number,
    userId: number,
    ctx: Context,
  ) {
    try {
      this.logger.log(`Certifying drawId=${drawId} by userId=${userId}`);

      return await ctx.prisma.$transaction(async (tx) => {
        await this.lock(scope, tx);
        const active = await this.activeDraw(scope, tx);

        if (active?.id !== drawId) {
          throw new NotFoundException('no such draw, or it has been redrawn');
        }
        await this.checkDrawable(scope, active.type, tx);

        // Replacing a lost badge moves its wins and then its copies; holding
        // the wins until the copies are awarded keeps the two in step.
        await tx.$queryRaw`SELECT "id" FROM "DrawWin" WHERE "drawId" = ${drawId} FOR UPDATE`;

        // Everything a win relied on has to still be true.
        const wins = await tx.drawWin.count({ where: { drawId } });
        const stillEntered =
          active.type === DrawType.DOOR_PRIZES
            ? await tx.attendee.count({
                where: {
                  AND: [
                    this.badgeWhere(scope, active.geekGuidesOnly),
                    { drawWins: { some: { drawId } } },
                  ],
                },
              })
            : wins;
        const awarded = await tx.$executeRaw`
          UPDATE "Copy" AS c
          SET "winnerId" = w."attendeeId"
          FROM "DrawWin" AS w
          JOIN "Attendee" AS a ON a."id" = w."attendeeId"
          WHERE w."drawId" = ${drawId}
            AND c."id" = w."copyId"
            AND c."collectionId" = ${scope.collectionId}
            AND c."winnable"
            AND c."dateRetired" IS NULL
            AND c."winnerId" IS NULL
            AND a."conventionId" = ${scope.conventionId}
            AND a."eligibleForPrizes"
            AND (
              w."checkOutId" IS NULL
              OR EXISTS (
                SELECT 1 FROM "Player" AS p
                WHERE p."checkOutId" = w."checkOutId"
                  AND p."attendeeId" = w."attendeeId"
                  AND p."wantToWin"
              )
            )`;
        const valid = Math.min(awarded, stillEntered);

        if (valid !== wins) {
          throw new ConflictException(
            `${wins - valid} of ${wins} wins are no longer valid, because a winner or copy has changed since the draw; redraw instead`,
          );
        }

        return await tx.draw.update({
          where: { id: drawId },
          data: { certifiedAt: new Date(), certifiedById: userId },
          include: drawInclude,
        });
      }, TRANSACTION_OPTIONS);
    } catch (ex) {
      this.logger.error(`Failed to certify drawId=${drawId}, ex=${ex}`);
      return Promise.reject(ex);
    }
  }

  private async runDraw(
    scope: DrawScope,
    options: DrawOptions,
    userId: number,
    replaces: { drawId: number; reason: string } | undefined,
    ctx: Context,
  ) {
    const { type, geekGuidesOnly, onePerConvention } =
      this.checkOptions(options);

    try {
      this.logger.log(
        `Drawing type=${type}, collectionId=${scope.collectionId}, conventionId=${scope.conventionId} by userId=${userId}, replacing drawId=${replaces?.drawId}`,
      );

      return await ctx.prisma.$transaction(async (tx) => {
        await this.lock(scope, tx);
        if (type === DrawType.DOOR_PRIZES) {
          await this.lockDoorPrizes(scope, tx);
        }
        const active = await this.activeDraw(scope, tx);
        await this.checkDrawable(scope, type, tx);

        if (onePerConvention) {
          const uncertified = await this.uncertifiedDoorPrizes(scope, tx);
          if (uncertified.length > 0) {
            throw new ConflictException(
              `certify the door prizes for ${uncertified.join(', ')} first`,
            );
          }
        }

        if (replaces) {
          if (active?.id !== replaces.drawId) {
            throw new NotFoundException('no such draw, or it has been redrawn');
          }
          await tx.draw.update({
            where: { id: active.id },
            data: { voidedAt: new Date(), voidReason: replaces.reason },
          });
        } else if (active) {
          throw new ConflictException(
            'this collection has already been drawn; redraw it instead',
          );
        }

        const { copies, previousWinnerIds } = await this.loadCopies(scope, tx);
        const { wins, unawardedCopyIds } =
          type === DrawType.DOOR_PRIZES
            ? pickDoorPrizeWinners(
                copies,
                await this.loadBadges(
                  scope,
                  { geekGuidesOnly, onePerConvention },
                  tx,
                ),
                previousWinnerIds,
              )
            : pickWinners(
                copies satisfies DrawCopy[],
                await this.loadPlays(scope, options, tx),
                previousWinnerIds,
              );

        if (wins.length === 0) {
          throw new ConflictException('there is nothing to draw');
        }

        const draw = await tx.draw.create({
          data: {
            ...scope,
            drawnById: userId,
            type,
            geekGuidesOnly,
            onePerConvention,
            minDuration: options.minDuration,
            maxDuration: options.maxDuration,
            wins: { createMany: { data: wins } },
          },
          include: drawInclude,
        });
        const unawarded = new Set(unawardedCopyIds);

        this.logger.log(
          `Drew drawId=${draw.id}: ${wins.length} wins, ${unawarded.size} copies unawarded`,
        );

        return {
          ...draw,
          unawardedCopies: copies.filter((copy) => unawarded.has(copy.id)),
        };
      }, TRANSACTION_OPTIONS);
    } catch (ex) {
      this.logger.error(
        `Failed to draw collectionId=${scope.collectionId}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  /**
   * Lock the collection until the transaction ends, so draws, redraws and
   * certifications of it run one at a time.
   */
  private async lock(scope: DrawScope, tx: Prisma.TransactionClient) {
    await tx.$queryRaw`SELECT "id" FROM "Collection" WHERE "id" = ${scope.collectionId} FOR UPDATE`;
  }

  /**
   * Make the convention's door prize draws run one at a time, so that each sees
   * who has won in the others. Badges can still be added meanwhile.
   */
  private async lockDoorPrizes(scope: DrawScope, tx: Prisma.TransactionClient) {
    await tx.$queryRaw`SELECT "id" FROM "Convention" WHERE "id" = ${scope.conventionId} FOR NO KEY UPDATE`;
  }

  /**
   * The names of the convention's other collections with door prizes that have
   * been drawn but not certified.
   */
  private async uncertifiedDoorPrizes(
    { conventionId, collectionId }: DrawScope,
    db: Prisma.TransactionClient,
  ) {
    const draws = await db.draw.findMany({
      where: {
        conventionId,
        collectionId: { not: collectionId },
        type: DrawType.DOOR_PRIZES,
        voidedAt: null,
        certifiedAt: null,
      },
      select: { collection: { select: { name: true } } },
      orderBy: { collection: { name: 'asc' } },
    });

    return draws.map((draw) => draw.collection.name);
  }

  /** Check that the collection can be drawn, or its draw certified. */
  private async checkDrawable(
    scope: DrawScope,
    type: DrawType,
    tx: Prisma.TransactionClient,
  ) {
    const collection = await this.findCollection(scope, tx);

    if (collection.archived) {
      throw new ConflictException('collection is archived');
    }
    if (!collection.allowWinning) {
      throw new ConflictException('winning is not enabled for this collection');
    }
    if (collection.prizeType && collection.prizeType !== type) {
      throw new ConflictException(
        `this collection can only be drawn for ${
          collection.prizeType === DrawType.DOOR_PRIZES
            ? 'door prizes'
            : 'Play and Win'
        }`,
      );
    }
    // Door prizes don't depend on plays, so they can be drawn at any time.
    if (type === DrawType.PLAY_AND_WIN && collection.playAndWinOpen) {
      throw new ConflictException('close Play and Win entries first');
    }
  }

  /** The collection's draw that isn't voided. Rejects if it is certified. */
  private async activeDraw(scope: DrawScope, tx: Prisma.TransactionClient) {
    const active = await tx.draw.findFirst({
      where: { collectionId: scope.collectionId, voidedAt: null },
    });

    if (active?.certifiedAt) {
      throw new ConflictException('the draw for this collection is certified');
    }
    if (active && active.conventionId !== scope.conventionId) {
      throw new ConflictException(
        'this collection has been drawn at another convention',
      );
    }

    return active;
  }

  /**
   * The collection, which must be used at the convention. The caller was
   * authorized for the convention's organization, so it must own both.
   */
  private async findCollection(
    { collectionId, conventionId }: DrawScope,
    db: Prisma.TransactionClient,
  ) {
    const link = await db.conventionCollections.findUnique({
      where: { conventionId_collectionId: { conventionId, collectionId } },
      include: { collection: true, convention: true },
    });

    if (
      !link ||
      link.collection.organizationId !== link.convention.organizationId
    ) {
      throw new NotFoundException('collection not found at this convention');
    }

    return {
      ...link.collection,
      playAndWinOpen: link.convention.playAndWinOpen,
    };
  }

  /** The copies to give away, and who has already won one. */
  private async loadCopies(
    { collectionId }: DrawScope,
    db: Prisma.TransactionClient,
  ) {
    const copies = await db.copy.findMany({
      where: {
        collectionId,
        winnable: true,
        dateRetired: null,
        winnerId: null,
      },
      select: {
        id: true,
        gameId: true,
        barcodeLabel: true,
        game: { select: { id: true, name: true } },
      },
      orderBy: { id: 'asc' },
    });

    const winners = await db.copy.findMany({
      where: { collectionId, winnerId: { not: null } },
      select: { winnerId: true },
    });

    return {
      copies,
      previousWinnerIds: winners.map((copy) => copy.winnerId as number),
    };
  }

  /**
   * The badges entered for door prizes: every badge at the convention that is
   * eligible for prizes and checked in, or just the geek guides among them. A geek guide is a
   * badge linked to an account with that role, at the convention or across its
   * organization.
   */
  private badgeWhere(
    { conventionId }: DrawScope,
    geekGuidesOnly: boolean,
  ): Prisma.AttendeeWhereInput {
    return {
      conventionId,
      eligibleForPrizes: true,
      checkedIn: true,
      ...(geekGuidesOnly && {
        user: {
          OR: [
            {
              UserConventionPermissions: {
                some: { conventionId, geekGuide: true },
              },
            },
            {
              UserOrganizationPermissions: {
                some: {
                  geekGuide: true,
                  organization: { conventions: { some: { id: conventionId } } },
                },
              },
            },
          ],
        },
      }),
    };
  }

  private async loadBadges(
    scope: DrawScope,
    {
      geekGuidesOnly,
      onePerConvention,
    }: { geekGuidesOnly: boolean; onePerConvention: boolean },
    db: Prisma.TransactionClient,
  ) {
    const attendees = await db.attendee.findMany({
      where: {
        ...this.badgeWhere(scope, geekGuidesOnly),
        ...(onePerConvention && {
          drawWins: {
            none: {
              draw: {
                conventionId: scope.conventionId,
                // This collection's own draw is about to be replaced.
                collectionId: { not: scope.collectionId },
                type: DrawType.DOOR_PRIZES,
                voidedAt: null,
              },
            },
          },
        }),
      },
      select: { id: true },
      orderBy: { id: 'asc' },
    });

    return attendees.map((attendee) => attendee.id);
  }

  private async loadPlays(
    { collectionId, conventionId }: DrawScope,
    { minDuration, maxDuration }: DrawOptions,
    db: Prisma.TransactionClient,
  ) {
    // Plays count per game across the collection, so a play of a copy that
    // isn't itself up for grabs (retired, say) still counts.
    const entered = {
      wantToWin: true,
      attendee: { conventionId, eligibleForPrizes: true },
    };
    const checkOuts = await db.checkOut.findMany({
      where: {
        copy: { collectionId },
        attendee: { conventionId },
        players: { some: entered },
      },
      select: {
        id: true,
        checkOut: true,
        checkIn: true,
        copy: { select: { gameId: true } },
        players: { where: entered, select: { attendeeId: true } },
      },
      orderBy: { id: 'asc' },
    });

    const plays: DrawPlay[] = [];
    for (const { id, checkOut, checkIn, copy, players } of checkOuts) {
      if (!copy || !checkIn) {
        continue;
      }
      const minutes = (checkIn.getTime() - checkOut.getTime()) / 60_000;
      if (
        (minDuration !== undefined && minutes < minDuration) ||
        (maxDuration !== undefined && minutes > maxDuration)
      ) {
        continue;
      }
      plays.push({
        id,
        gameId: copy.gameId,
        attendeeIds: players.map((player) => player.attendeeId),
      });
    }

    return plays;
  }

  /** Reject options that make no sense together, and fill in the defaults. */
  private checkOptions({
    type = DrawType.PLAY_AND_WIN,
    minDuration,
    maxDuration,
    geekGuidesOnly = false,
    onePerConvention = false,
  }: DrawOptions) {
    if (type === DrawType.DOOR_PRIZES) {
      if (minDuration !== undefined || maxDuration !== undefined) {
        throw new BadRequestException('door prizes have no duration limits');
      }
    } else if (geekGuidesOnly) {
      throw new BadRequestException('geekGuidesOnly is for door prizes only');
    } else if (onePerConvention) {
      throw new BadRequestException('onePerConvention is for door prizes only');
    }
    if (
      minDuration !== undefined &&
      maxDuration !== undefined &&
      minDuration > maxDuration
    ) {
      throw new BadRequestException('minDuration is more than maxDuration');
    }

    return { type, geekGuidesOnly, onePerConvention };
  }
}
