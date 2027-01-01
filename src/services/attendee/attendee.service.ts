import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Context } from '../prisma/context';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import {
  attendeeLogIds,
  changedFields,
  loggableError,
} from '../../utils/attendee-log';
import { badgeNamesMatch } from '../../utils/badge-name';
import { PronounsMatcher, PronounsRelationInput } from '../../utils/pronouns';
import { generateRegistrationCode } from '../../utils/registration-code';

// Player search limits (see searchPlayers).
export const PLAYER_SEARCH_MIN_LENGTH = 3;
export const PLAYER_SEARCH_MAX_RESULTS = 25;
// How many past tablemates previousPlayers returns.
export const PREVIOUS_PLAYERS_MAX_RESULTS = 12;

@Injectable()
export class AttendeeService {
  private readonly logger: RuleslawyerLogger = new RuleslawyerLogger(
    AttendeeService.name,
  );
  constructor() {}

  async createAttendee(data: Prisma.AttendeeCreateInput, ctx: Context) {
    try {
      this.logger.log(`Creating attendee with ${attendeeLogIds(data)}`);
      // Every new attendee gets a freshly generated registration code.
      return await ctx.prisma.attendee.create({
        data: {
          ...data,
          registrationCode: generateRegistrationCode(),
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to create attendee with ${attendeeLogIds(data)}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  /**
   * Creates or updates an attendee from Tabletop.Events. Resolves null, changing
   * nothing, when they were disconnected from it here.
   */
  async syncAttendee(data: Prisma.AttendeeCreateInput, ctx: Context) {
    try {
      this.logger.log(`Syncing attendee with ${attendeeLogIds(data)}`);

      // Transferring, replacing or disconnecting a badge clears its
      // tteBadgeNumber but keeps the id. Without this check the upsert would find no match, and try to
      // create a second attendee with the same badge number.
      if (data.tteBadgeId) {
        const detached = await ctx.prisma.attendee.findFirst({
          where: {
            conventionId: Number(data.convention.connect?.id),
            tteBadgeId: data.tteBadgeId,
            tteBadgeNumber: null,
          },
          select: { id: true },
        });
        if (detached) {
          this.logger.log(
            `Skipping attendee disconnected from TTE with id=${detached.id}`,
          );
          return null;
        }
      }

      // Keep the existing registration code when re-syncing an attendee.
      const updateData = { ...data };
      delete updateData.registrationCode;

      return await ctx.prisma.attendee.upsert({
        where: {
          conventionId_tteBadgeNumber: {
            conventionId: Number(data.convention.connect?.id),
            tteBadgeNumber: Number(data.tteBadgeNumber),
          },
        },
        create: data,
        update: updateData,
      });
    } catch (ex) {
      this.logger.error(
        `Failed to sync attendee with ${attendeeLogIds(data)}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async attendee(data: Prisma.AttendeeWhereUniqueInput, ctx: Context) {
    try {
      this.logger.log(`Getting attendee with ${attendeeLogIds(data)}`);
      return await ctx.prisma.attendee.findUnique({
        where: data,
        include: {
          convention: {
            include: {
              organization: true,
            },
          },
          user: true,
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to get attendee with ${attendeeLogIds(data)}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async attendeeWithCheckouts(
    data: Prisma.AttendeeWhereUniqueInput,
    ctx: Context,
  ) {
    try {
      this.logger.log(
        `Getting attendee with checkouts with ${attendeeLogIds(data)}`,
      );
      return await ctx.prisma.attendee.findUnique({
        where: data,
        include: {
          checkOuts: true,
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to get attendee with checkouts with ${attendeeLogIds(data)}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async attendees(conventionId: number, ctx: Context) {
    try {
      return await ctx.prisma.attendee.findMany({
        where: {
          conventionId: conventionId,
        },
        orderBy: [
          {
            badgeLastName: 'asc',
          },
          {
            badgeFirstName: 'asc',
          },
        ],
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async attendeesWithPronounsAndBadgeTypes(conventionId: number, ctx: Context) {
    try {
      this.logger.log(`Getting attendees for conventionId=${conventionId}`);
      return await ctx.prisma.attendee.findMany({
        where: {
          conventionId: conventionId,
        },
        include: {
          pronouns: true,
          badgeType: true,
        },
        orderBy: [
          {
            badgeTypeId: 'asc',
          },
          {
            badgeLastName: 'asc',
          },
          {
            badgeFirstName: 'asc',
          },
        ],
      });
    } catch (ex) {
      this.logger.error(
        `Failed to get attendees for conventionId=${conventionId}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  // Find attendees of a convention to add as players to a play: an exact badge
  // number, or a name where every word of the search starts a word of the badge
  // name ("ada lov" finds "Ada Lovelace"). Name searches need at least
  // PLAYER_SEARCH_MIN_LENGTH characters. Same anti-enumeration rule as the
  // legacy prize-entry attendee search: more than PLAYER_SEARCH_MAX_RESULTS
  // matches is refused as too broad, so no single query can pull a large slice
  // of the attendee list. These are other people's records, so only id, badge
  // name and badge number are returned (the number tells apart people who share
  // a name).
  async searchPlayers(
    conventionId: number,
    search: string,
    ctx: Context,
  ): Promise<{
    attendees: { id: number; badgeName: string; badgeNumber: string }[];
    tooBroad: boolean;
  }> {
    const query = (search ?? '').trim();
    const select = { id: true, badgeName: true, badgeNumber: true };
    const orderBy = { badgeName: 'asc' } as const;

    try {
      if (!query) {
        return { attendees: [], tooBroad: false };
      }

      let matches = await ctx.prisma.attendee.findMany({
        where: { conventionId: conventionId, badgeNumber: query },
        select,
        orderBy,
      });

      if (!matches.length && query.length >= PLAYER_SEARCH_MIN_LENGTH) {
        const words = query.toLowerCase().split(/\s+/);
        // The database narrows to names containing every word; the prefix rule
        // is applied here, as Prisma has no word-start filter.
        const candidates = await ctx.prisma.attendee.findMany({
          where: {
            conventionId: conventionId,
            AND: words.map((w) => ({
              badgeName: { contains: w, mode: 'insensitive' as const },
            })),
          },
          select,
          orderBy,
        });
        matches = candidates.filter((a) => {
          const nameWords = a.badgeName.toLowerCase().split(/\s+/);
          return words.every((w) => nameWords.some((n) => n.startsWith(w)));
        });
      }

      if (matches.length > PLAYER_SEARCH_MAX_RESULTS) {
        this.logger.warn(
          `Player search for conventionId=${conventionId} matched ${matches.length} (> ${PLAYER_SEARCH_MAX_RESULTS}); refusing as too broad`,
        );
        return { attendees: [], tooBroad: true };
      }

      return { attendees: matches, tooBroad: false };
    } catch (ex) {
      this.logger.error(
        `Failed to search players for conventionId=${conventionId}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  // The user's past tablemates at a convention, to add as players with one
  // tap: attendees recorded on any play there that the user was in or that one
  // of the user's badges checked out. Most plays together first, then by name;
  // at most PREVIOUS_PLAYERS_MAX_RESULTS. excludeAttendeeId (the checkout's own
  // badge, already at the table) is left out. Same fields as searchPlayers:
  // these people already appear by badge name in the user's play history.
  // userId is null at a kiosk, where only the badge is known; then it's the
  // badge's tablemates.
  async previousPlayers(
    conventionId: number,
    userId: number | null,
    excludeAttendeeId: number,
    ctx: Context,
  ): Promise<{ id: number; badgeName: string; badgeNumber: string }[]> {
    const self = userId === null ? { id: excludeAttendeeId } : { userId };
    const playedTogether = {
      checkOut: {
        OR: [{ attendee: self }, { players: { some: { attendee: self } } }],
      },
    };

    try {
      const tablemates = await ctx.prisma.attendee.findMany({
        where: {
          conventionId: conventionId,
          id: { not: excludeAttendeeId },
          players: { some: playedTogether },
        },
        select: {
          id: true,
          badgeName: true,
          badgeNumber: true,
          _count: { select: { players: { where: playedTogether } } },
        },
      });

      return tablemates
        .sort(
          (a, b) =>
            b._count.players - a._count.players ||
            a.badgeName.localeCompare(b.badgeName),
        )
        .slice(0, PREVIOUS_PLAYERS_MAX_RESULTS)
        .map(({ id, badgeName, badgeNumber }) => ({
          id,
          badgeName,
          badgeNumber,
        }));
    } catch (ex) {
      this.logger.error(
        `Failed to get previous players for conventionId=${conventionId}, userId=${userId}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async updateAttendee(
    params: {
      where: Prisma.AttendeeWhereUniqueInput;
      data: Prisma.AttendeeUpdateInput;
    },
    ctx: Context,
  ) {
    const { where, data } = params;

    try {
      this.logger.log(
        `Updating attendee with ${attendeeLogIds(where)}, fields=${changedFields(data)}`,
      );
      return await ctx.prisma.attendee.update({ data, where });
    } catch (ex) {
      this.logger.error(
        `Failed to update attendee with ${attendeeLogIds(where)}, fields=${changedFields(data)}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async transferBadge(
    conventionId: number,
    badgeTransferData: {
      fromBadgeNumber: string;
      newBadgeFirstName: string;
      newBadgeLastName: string;
      // Free-text pronouns, connected case-insensitively or created (see
      // pronounsRelationInput). Not exposed over HTTP (it would
      // let callers create arbitrary Pronouns rows); kept for internal callers.
      newBadgePronouns?: string;
      newBadgeEmail: string | null;
      newBadgeName: string;
      newBadgeLegalName: string;
      newBadgePronounsId: number | null;
    },
    ctx: Context,
  ) {
    try {
      this.logger.log(
        `Transferring badge for conventionId=${conventionId}, fromBadgeNumber=${badgeTransferData.fromBadgeNumber}`,
      );

      const pronounData: PronounsRelationInput =
        badgeTransferData.newBadgePronounsId
          ? { connect: { id: badgeTransferData.newBadgePronounsId } }
          : await this.pronounsRelationInput(
              badgeTransferData.newBadgePronouns || 'Prefer Not To Say',
              ctx,
            );

      return await ctx.prisma.attendee.update({
        where: {
          conventionId_badgeNumber: {
            conventionId: conventionId,
            badgeNumber: badgeTransferData.fromBadgeNumber,
          },
        },
        data: {
          badgeFirstName: badgeTransferData.newBadgeFirstName,
          badgeLastName: badgeTransferData.newBadgeLastName,
          legalName: badgeTransferData.newBadgeLegalName,
          badgeName: badgeTransferData.newBadgeName,
          email: badgeTransferData.newBadgeEmail,
          pronouns: pronounData,
          user: {
            disconnect: true,
          },
          // Tabletop.Events still has the original person. See syncAttendee.
          tteBadgeNumber: null,
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to transfer badge for conventionId=${conventionId}, fromBadgeNumber=${badgeTransferData.fromBadgeNumber}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async replaceBadge(
    conventionId: number,
    badgeReplacementData: {
      fromBadgeNumber: string;
      toBadgeNumber: string;
    },
    ctx: Context,
  ) {
    try {
      this.logger.log(
        `Updating badge replacement for conventionId=${conventionId}, badgeReplacementData=${JSON.stringify(
          badgeReplacementData,
        )}`,
      );

      return await ctx.prisma.$transaction(async (prisma) => {
        const oldBadge = await prisma.attendee.findUnique({
          where: {
            conventionId_badgeNumber: {
              conventionId: conventionId,
              badgeNumber: badgeReplacementData.fromBadgeNumber,
            },
          },
        });

        const newBadge = await prisma.attendee.findUnique({
          where: {
            conventionId_badgeNumber: {
              conventionId: conventionId,
              badgeNumber: badgeReplacementData.toBadgeNumber,
            },
          },
        });

        if (!oldBadge) {
          throw new NotFoundException(
            `Attendee with badge number ${badgeReplacementData.fromBadgeNumber} not found for convention ${conventionId}`,
          );
        }

        if (!newBadge) {
          throw new NotFoundException(
            `Attendee with badge number ${badgeReplacementData.toBadgeNumber} not found for convention ${conventionId}`,
          );
        }

        // A replacement overwrites the new badge, so it can't be one that is
        // in use or lost, which includes the badge being replaced.
        if (newBadge.lostBadge || newBadge.id === oldBadge.id) {
          throw new ConflictException(
            "A lost badge can't be used as the replacement.",
          );
        }

        if (newBadge.checkedIn) {
          throw new ConflictException(
            'The replacement badge is already checked in.',
          );
        }

        await prisma.attendee.update({
          where: {
            conventionId_badgeNumber: {
              conventionId: conventionId,
              badgeNumber: badgeReplacementData.fromBadgeNumber,
            },
          },
          data: {
            badgeLastName: oldBadge.badgeLastName + ' (Lost Badge)',
            badgeName: oldBadge.badgeName + ' (Lost Badge)',
            eligibleForPrizes: false,
            lostBadge: true,
            // Identity now lives on the replacement badge; clear it here so the
            // person isn't split across two records.
            userId: null,
            email: null,
            // Stop syncing both badges: Tabletop.Events doesn't know about the
            // replacement. See syncAttendee.
            tteBadgeNumber: null,
          },
        });

        await prisma.attendee.update({
          where: {
            conventionId_badgeNumber: {
              conventionId: conventionId,
              badgeNumber: badgeReplacementData.toBadgeNumber,
            },
          },
          data: {
            badgeFirstName: oldBadge.badgeFirstName,
            badgeLastName: oldBadge.badgeLastName,
            legalName: oldBadge.legalName,
            badgeName: oldBadge.badgeName,
            email: oldBadge.email,
            eligibleForPrizes: oldBadge.eligibleForPrizes,
            checkedIn: oldBadge.checkedIn,
            user: oldBadge.userId
              ? { connect: { id: oldBadge.userId } }
              : { disconnect: true },
            pronouns: oldBadge.pronounsId
              ? { connect: { id: oldBadge.pronounsId } }
              : { disconnect: true },
            tteBadgeNumber: null,
          },
        });

        await prisma.checkOut.updateMany({
          where: {
            attendeeId: oldBadge.id,
          },
          data: {
            attendeeId: newBadge?.id,
          },
        });

        // Before the copies: certifying a draw locks its wins and then awards
        // the copies from them, so in this order a concurrent certification
        // can't leave a copy with the old badge.
        await prisma.drawWin.updateMany({
          where: {
            attendeeId: oldBadge.id,
          },
          data: {
            attendeeId: newBadge.id,
          },
        });

        await prisma.copy.updateMany({
          where: {
            winnerId: oldBadge.id,
          },
          data: {
            winnerId: newBadge.id,
          },
        });

        await prisma.player.updateMany({
          where: {
            attendeeId: oldBadge.id,
          },
          data: {
            attendeeId: newBadge.id,
          },
        });
      });
    } catch (ex) {
      this.logger.error(
        `Failed to update badge replacement for conventionId=${conventionId}, badgeReplacementData=${JSON.stringify(
          badgeReplacementData,
        )}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async getPronouns(ctx: Context) {
    try {
      this.logger.log(`Getting pronouns`);
      return await ctx.prisma.pronouns.findMany({
        orderBy: {
          pronouns: 'asc',
        },
      });
    } catch (ex) {
      this.logger.error(`Failed to get pronouns, ex=${ex}`);
      return Promise.reject(ex);
    }
  }

  // Relation input attaching free-text pronouns to an attendee, connecting to
  // an existing row case-insensitively (see PronounsMatcher). The query only
  // narrows the candidates; the matcher makes the final comparison.
  async pronounsRelationInput(
    pronouns: string,
    ctx: Context,
  ): Promise<PronounsRelationInput> {
    const existing = await ctx.prisma.pronouns.findMany({
      where: { pronouns: { equals: pronouns, mode: 'insensitive' } },
      select: { id: true, pronouns: true },
    });
    return new PronounsMatcher(existing).relationInput(pronouns);
  }

  // The code and badge number must match exactly; the name is compared
  // leniently because people type it by hand (see badgeNamesMatch). Lost badges
  // have been replaced, so they can't be claimed.
  async attendeeQrCodeLookup(
    qrCode: string,
    badgeName: string,
    badgeNumber: string,
    ctx: Context,
  ) {
    const attendee = await ctx.prisma.attendee.findFirst({
      where: {
        registrationCode: qrCode,
        badgeNumber: badgeNumber,
        lostBadge: false,
      },
    });
    return attendee && badgeNamesMatch(attendee.badgeName, badgeName)
      ? attendee
      : null;
  }

  // For kiosk check-in with a typed number: badge numbers are only unique
  // within a convention, so the lookup needs one. Lost badges have been
  // replaced, so they can't be checked in.
  async attendeeBadgeLookup(
    conventionId: number,
    badgeNumber: string,
    ctx: Context,
  ) {
    const attendee = await ctx.prisma.attendee.findUnique({
      where: { conventionId_badgeNumber: { conventionId, badgeNumber } },
    });
    return attendee && !attendee.lostBadge ? attendee : null;
  }

  // For kiosk check-in with a scanned badge, limited to the kiosk's convention.
  // Lost badges are left out, as above.
  async attendeeBadgeQrLookup(
    conventionId: number,
    qrCode: string,
    ctx: Context,
  ) {
    return await ctx.prisma.attendee.findFirst({
      where: { conventionId, registrationCode: qrCode, lostBadge: false },
    });
  }

  // A user's badges with the convention each is for (name only: the convention's
  // logo blobs stay out) and their pronouns, most recent convention first.
  async getByUserId(userId: number, ctx: Context) {
    return await ctx.prisma.attendee.findMany({
      where: { userId: userId },
      include: {
        convention: { select: { id: true, name: true } },
        pronouns: true,
      },
      orderBy: { convention: { startDate: 'desc' } },
    });
  }

  async getByUserIdAndConvention(userId: number, conId: number, ctx: Context) {
    return await ctx.prisma.attendee.findFirst({
      where: { userId: userId, conventionId: conId },
    });
  }
}
