import { Injectable } from '@nestjs/common';
import { User, Prisma } from '@prisma/client';
import { Context } from '../prisma/context';

@Injectable()
export class UserService {
  constructor() {}

  async user(
    userWhereUniqueInput: Prisma.UserWhereUniqueInput,
    ctx: Context,
  ): Promise<User | null> {
    try {
      return await ctx.prisma.user.findUnique({
        where: userWhereUniqueInput,
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async convertToUserId(id: string, ctx: Context) {
    let userId: number = Number(id);

    if (!Number.isInteger(userId)) {
      const user = await ctx.prisma.user.findUnique({
        where: { email: id },
      });

      userId = Number(user?.id);
    }

    return userId;
  }

  async createUser(data: Prisma.UserCreateInput, ctx: Context): Promise<User> {
    try {
      return await ctx.prisma.user.create({
        data,
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async updateUser(
    params: {
      where: Prisma.UserWhereUniqueInput;
      data: Prisma.UserUpdateInput;
    },
    ctx: Context,
  ): Promise<User> {
    const { where, data } = params;
    try {
      return await ctx.prisma.user.update({
        data,
        where,
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async getUserCount(ctx: Context) {
    return ctx.prisma.user.count();
  }

  async getCheckOutsAndPlays(userId: number, ctx: Context) {
    try {
      const checkOuts = await ctx.prisma.checkOut.findMany({
        where: { attendee: { userId: userId } },
        orderBy: { checkOut: 'desc' },
        // The collection says whether a play can be entered (allowWinning).
        include: { copy: { include: { game: true, collection: true } } },
      });

      // Each play carries the convention it was at (via the user's own badge),
      // its session (the checkout), the game played, and everyone recorded at
      // the table. Other players are other attendees' records, so only their
      // badge name is selected: never legal name, email, barcode or badge
      // number.
      const plays = await ctx.prisma.player.findMany({
        where: { attendee: { userId: userId } },
        orderBy: { checkOut: { checkOut: 'desc' } },
        include: {
          attendee: {
            select: { convention: { select: { id: true, name: true } } },
          },
          checkOut: {
            include: {
              copy: { include: { game: true, collection: true } },
              players: {
                orderBy: { id: 'asc' },
                include: {
                  attendee: { select: { id: true, badgeName: true } },
                },
              },
            },
          },
        },
      });

      return { checkOuts, plays };
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  // One of the user's own checkouts, for entering a play: its copy, game and
  // collection (allowWinning), and the user's badge on it with its convention.
  // Null when there is no such checkout or it was made on someone else's badge,
  // so another user's checkout is indistinguishable from a missing one. Only
  // the badge fields the form shows are selected.
  async getPlayEntry(userId: number, checkOutId: number, ctx: Context) {
    try {
      return await ctx.prisma.checkOut.findFirst({
        where: { id: checkOutId, attendee: { userId: userId } },
        include: {
          copy: { include: { game: true, collection: true } },
          attendee: {
            select: {
              id: true,
              badgeName: true,
              badgeNumber: true,
              conventionId: true,
              convention: { select: { id: true, name: true } },
            },
          },
        },
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }
}
