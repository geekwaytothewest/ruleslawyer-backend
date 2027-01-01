import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { gameNameSearchClauses } from '../../utils/game-name-search';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import { CheckOutService } from '../check-out/check-out.service';
import { Context } from '../prisma/context';

// How many checkouts the recent and longest lists hold.
const CHECKOUT_LIST_SIZE = 10;

// A full attendee row holds the badge-claim registrationCode, legal name and
// email, so only what the library desk shows is selected.
const attendeeSelect = {
  select: { id: true, badgeName: true, badgeNumber: true },
} satisfies Prisma.AttendeeDefaultArgs;

const copySummarySelect = {
  id: true,
  barcodeLabel: true,
  game: { select: { id: true, name: true } },
  collection: { select: { id: true, name: true } },
} satisfies Prisma.CopySelect;

const copySelect = {
  ...copySummarySelect,
  checkOuts: {
    where: { checkIn: null },
    select: { id: true, checkOut: true, attendee: attendeeSelect },
  },
} satisfies Prisma.CopySelect;

const checkOutSelect = {
  id: true,
  checkOut: true,
  checkIn: true,
  attendee: attendeeSelect,
  copy: { select: copySummarySelect },
} satisfies Prisma.CheckOutSelect;

/**
 * What a scanned or typed code may be stored as. Scanners pad barcodes with
 * zeroes that the stored codes don't have, so the unpadded form goes first.
 */
function codeCandidates(code: string): string[] {
  const unpadded = /^\d+$/.test(code) ? code.replace(/^0+(?=\d)/, '') : code;
  return [...new Set([unpadded, code])];
}

/** The library desk: finding copies, and checking them out and in. */
@Injectable()
export class LibrarianService {
  private readonly logger = new RuleslawyerLogger(LibrarianService.name);

  constructor(private readonly checkOutService: CheckOutService) {}

  /** The convention's games that are out, most recently checked out first. */
  async recentCheckOuts(conventionId: number, ctx: Context) {
    return await this.openCheckOuts(conventionId, 'desc', ctx);
  }

  /** The convention's games that are out, out the longest first. */
  async longestCheckOuts(conventionId: number, ctx: Context) {
    return await this.openCheckOuts(conventionId, 'asc', ctx);
  }

  /** Copies in the convention's collections, by game name or copy ID. */
  async searchCopies(conventionId: number, search: string, ctx: Context) {
    this.logger.log(
      `Searching copies for conventionId=${conventionId}, search=${search}`,
    );
    const codes = codeCandidates(search);

    return await ctx.prisma.copy.findMany({
      where: {
        collection: { conventions: { some: { conventionId } } },
        OR: [
          { game: { OR: gameNameSearchClauses(search) } },
          { barcodeLabel: { in: codes } },
          { barcode: { in: codes } },
        ],
      },
      select: copySelect,
      orderBy: [{ game: { name: 'asc' } }, { id: 'asc' }],
    });
  }

  /** A copy by its barcode or ID, with the checkout it is out on, if any. */
  async copy(conventionId: number, code: string, ctx: Context) {
    const { id } = await this.findCopy(conventionId, code, ctx);
    return await ctx.prisma.copy.findUniqueOrThrow({
      where: { id },
      select: copySelect,
    });
  }

  async checkOut(
    conventionId: number,
    code: string,
    { badge, overrideLimit }: { badge: string; overrideLimit: boolean },
    user: any,
    ctx: Context,
  ) {
    const copy = await this.findCopy(conventionId, code, ctx);

    // A badge's barcode wins over another badge's number.
    const where = { conventionId };
    const attendee =
      (await ctx.prisma.attendee.findFirst({
        where: { ...where, barcode: badge },
        select: { barcode: true, lostBadge: true },
      })) ??
      (await ctx.prisma.attendee.findFirst({
        where: { ...where, badgeNumber: badge },
        select: { barcode: true, lostBadge: true },
      }));

    if (!attendee) {
      this.logger.error(
        `Attendee not found with conventionId=${conventionId}, badge=${badge}`,
      );
      throw new NotFoundException('attendee not found');
    }

    if (attendee.lostBadge) {
      this.logger.error(
        `Badge reported lost with conventionId=${conventionId}, badge=${badge}`,
      );
      throw new ConflictException('badge reported lost');
    }

    const { id } = await this.checkOutService.checkOut(
      copy.collectionId,
      copy.barcode,
      conventionId,
      attendee.barcode,
      overrideLimit,
      ctx,
      user,
    );
    return await this.checkOutById(id, ctx);
  }

  async checkIn(conventionId: number, code: string, ctx: Context) {
    const copy = await this.findCopy(conventionId, code, ctx);
    const { id } = await this.checkOutService.checkIn(
      copy.collectionId,
      copy.barcode,
      ctx,
    );
    return await this.checkOutById(id, ctx);
  }

  private async openCheckOuts(
    conventionId: number,
    order: Prisma.SortOrder,
    ctx: Context,
  ) {
    return await ctx.prisma.checkOut.findMany({
      // Attendees are per-convention rows, so the borrower scopes a checkout
      // to its convention.
      where: { checkIn: null, attendee: { conventionId } },
      orderBy: { checkOut: order },
      take: CHECKOUT_LIST_SIZE,
      select: checkOutSelect,
    });
  }

  private async checkOutById(id: number, ctx: Context) {
    return await ctx.prisma.checkOut.findUniqueOrThrow({
      where: { id },
      select: checkOutSelect,
    });
  }

  /**
   * Find a copy by what was scanned or typed: its barcode, or else the ID on
   * its label. Any copy of the convention's organization will do, so that a
   * game from a collection that isn't at the convention can still be returned.
   */
  private async findCopy(conventionId: number, code: string, ctx: Context) {
    const codes = codeCandidates(code.trim());

    const convention = await ctx.prisma.convention.findUnique({
      where: { id: conventionId },
      select: { organizationId: true },
    });
    if (!convention) {
      throw new NotFoundException('convention not found');
    }

    const copies = await ctx.prisma.copy.findMany({
      where: {
        organizationId: convention.organizationId,
        OR: [{ barcode: { in: codes } }, { barcodeLabel: { in: codes } }],
      },
      select: {
        id: true,
        barcode: true,
        barcodeLabel: true,
        collectionId: true,
      },
    });

    // One copy's barcode can be another's label.
    for (const c of codes) {
      const copy =
        copies.find((found) => found.barcode === c) ??
        copies.find((found) => found.barcodeLabel === c);
      if (copy) return copy;
    }

    this.logger.error(
      `Copy not found with conventionId=${conventionId}, code=${code}`,
    );
    throw new NotFoundException('copy not found');
  }
}
