import { Injectable } from '@nestjs/common';
import { User, Prisma } from '@prisma/client';
import { Context } from '../prisma/context';

// User search limits (see searchUsers). The search spans every account on the
// platform, so it needs a few characters and returns only a short list.
export const USER_SEARCH_MIN_LENGTH = 3;
export const USER_SEARCH_MAX_RESULTS = 20;

@Injectable()
export class UserService {
  constructor() {}

  /**
   * Accounts whose email or name contains every word of the search (case
   * ignored), for staff linking an account to an attendee. Only id, email and
   * name are selected. Empty when the search is shorter than
   * USER_SEARCH_MIN_LENGTH; at most USER_SEARCH_MAX_RESULTS, by name then email.
   */
  async searchUsers(
    search: string,
    ctx: Context,
  ): Promise<{ id: number; email: string; name: string | null }[]> {
    const query = (search ?? '').trim();

    if (query.length < USER_SEARCH_MIN_LENGTH) {
      return [];
    }

    // Each word may match either field, so "jane gmail" finds Jane's gmail
    // account and "doe jane" finds "Jane Doe".
    const words = query.split(/\s+/);

    try {
      return await ctx.prisma.user.findMany({
        where: {
          AND: words.map((w) => ({
            OR: [
              { email: { contains: w, mode: 'insensitive' as const } },
              { name: { contains: w, mode: 'insensitive' as const } },
            ],
          })),
        },
        select: { id: true, email: true, name: true },
        orderBy: [{ name: 'asc' }, { email: 'asc' }],
        take: USER_SEARCH_MAX_RESULTS,
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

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

  /**
   * Binds an Auth0 sub to the account, only if it has none yet. True when this
   * call bound it; false when the account already had a sub (another identity,
   * or this one bound by a concurrent request), which is never overwritten.
   */
  async bindAuth0Sub(id: number, sub: string, ctx: Context): Promise<boolean> {
    const { count } = await ctx.prisma.user.updateMany({
      where: { id, auth0Sub: null },
      data: { auth0Sub: sub },
    });
    return count === 1;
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
      // The collection says whether a play counts toward Play & Win
      // (allowWinning), and the convention whether it is still open.
      const convention = {
        select: { id: true, name: true, playAndWinOpen: true },
      };
      const checkOuts = await ctx.prisma.checkOut.findMany({
        where: { attendee: { userId: userId } },
        orderBy: { checkOut: 'desc' },
        include: {
          copy: { include: { game: true, collection: true } },
          attendee: { select: { convention } },
        },
      });

      // Each play carries the convention it was at (via the user's own badge),
      // its session (the checkout), who checked the game out, the game played,
      // and everyone recorded at the table. The borrower and other players are
      // other attendees' records, so only their id and badge name are selected:
      // never legal name, email, barcode or badge number.
      const plays = await ctx.prisma.player.findMany({
        where: { attendee: { userId: userId } },
        orderBy: { checkOut: { checkOut: 'desc' } },
        include: {
          attendee: { select: { convention } },
          checkOut: {
            include: {
              attendee: { select: { id: true, badgeName: true } },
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

  /** Whether any attendee record, at any convention, is linked to the user. */
  async hasBadges(userId: number, ctx: Context): Promise<boolean> {
    const badge = await ctx.prisma.attendee.findFirst({
      where: { userId },
      select: { id: true },
    });
    return !!badge;
  }

  // What the user's badges have won, most recently certified draw first. Wins
  // are provisional until their draw is certified, so the others are left out:
  // a redraw could still take them away.
  async getPrizes(userId: number, ctx: Context) {
    return await ctx.prisma.drawWin.findMany({
      where: {
        attendee: { userId: userId },
        draw: { certifiedAt: { not: null }, voidedAt: null },
      },
      orderBy: [
        { draw: { certifiedAt: 'desc' } },
        { copy: { game: { name: 'asc' } } },
      ],
      select: {
        id: true,
        draw: { select: { type: true, certifiedAt: true } },
        copy: {
          select: {
            id: true,
            barcodeLabel: true,
            game: true,
            collection: { select: { id: true, name: true } },
          },
        },
        attendee: {
          select: {
            badgeNumber: true,
            convention: { select: { id: true, name: true } },
          },
        },
      },
    });
  }

  // One of the user's own checkouts, for entering or editing a play: its copy,
  // game and collection (allowWinning), the user's badge on it with its
  // convention, and the players already entered (none until it's submitted).
  // Null when there is no such checkout or it was made on someone else's badge,
  // so another user's checkout is indistinguishable from a missing one. Only
  // the badge fields the form shows are selected, for players as for the user.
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
              convention: {
                select: { id: true, name: true, playAndWinOpen: true },
              },
            },
          },
          players: {
            orderBy: { id: 'asc' },
            select: {
              attendeeId: true,
              rating: true,
              wantToWin: true,
              attendee: {
                select: { id: true, badgeName: true, badgeNumber: true },
              },
            },
          },
        },
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }
}
