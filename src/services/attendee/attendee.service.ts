import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Context } from '../prisma/context';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import {
  attendeeLogIds,
  changedFields,
  loggableError,
} from '../../utils/attendee-log';

@Injectable()
export class AttendeeService {
  private readonly logger: RuleslawyerLogger = new RuleslawyerLogger(
    AttendeeService.name,
  );
  constructor() {}

  async createAttendee(data: Prisma.AttendeeCreateInput, ctx: Context) {
    try {
      this.logger.log(`Creating attendee with ${attendeeLogIds(data)}`);
      return await ctx.prisma.attendee.create({ data });
    } catch (ex) {
      this.logger.error(
        `Failed to create attendee with ${attendeeLogIds(data)}, ex=${loggableError(ex)}`,
      );
      return Promise.reject(ex);
    }
  }

  async syncAttendee(data: Prisma.AttendeeCreateInput, ctx: Context) {
    try {
      this.logger.log(`Syncing attendee with ${attendeeLogIds(data)}`);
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
      // Free-text pronouns to connectOrCreate. Not exposed over HTTP (it would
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

      let pronounData: any = {
        connectOrCreate: {
          create: {
            pronouns: badgeTransferData.newBadgePronouns
              ? badgeTransferData.newBadgePronouns
              : 'Prefer Not To Say',
          },
          where: {
            pronouns: badgeTransferData.newBadgePronouns
              ? badgeTransferData.newBadgePronouns
              : 'Prefer Not To Say',
          },
        },
      };

      if (badgeTransferData.newBadgePronounsId) {
        pronounData = {
          connect: {
            id: badgeTransferData.newBadgePronounsId,
          },
        };
      }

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
          throw new Error(
            `Attendee with badge number ${badgeReplacementData.fromBadgeNumber} not found for convention ${conventionId}`,
          );
        }

        if (!newBadge) {
          throw new Error(
            `Attendee with badge number ${badgeReplacementData.toBadgeNumber} not found for convention ${conventionId}`,
          );
        }

        if (
          !newBadge.badgeName.startsWith('Attendee Blank') &&
          !newBadge.badgeName.startsWith('Blank Vendor')
        ) {
          throw new Error(
            `Badge replacement can only be done to unassigned badges.`,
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
            user: oldBadge.userId
              ? { connect: { id: oldBadge.userId } }
              : { disconnect: true },
            pronouns: oldBadge.pronounsId
              ? { connect: { id: oldBadge.pronounsId } }
              : { disconnect: true },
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

  async attendeeQrCodeLookup(
    qrCode: string,
    badgeName: string,
    badgeNumber: string,
    ctx: Context,
  ) {
    return await ctx.prisma.attendee.findFirst({
      where: {
        registrationCode: qrCode,
        badgeName: badgeName,
        badgeNumber: badgeNumber,
      },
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
