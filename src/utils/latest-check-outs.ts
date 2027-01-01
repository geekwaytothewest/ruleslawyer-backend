import { CheckOut } from '@prisma/client';
import { Context } from '../services/prisma/context';

/**
 * Gives each copy a `checkOuts` holding just its latest checkout, or nothing if
 * it was never checked out. It shows whether the copy is out; the full history
 * would let attendees count plays per game.
 *
 * Use this instead of including `checkOuts` with `take: 1`. Prisma carries that
 * out by loading every checkout the copies ever had and dropping the rest,
 * which gets slower with each convention.
 */
export async function withLatestCheckOuts<T extends { id: number }>(
  copies: T[],
  ctx: Context,
): Promise<(T & { checkOuts: CheckOut[] })[]> {
  if (copies.length === 0) {
    return [];
  }

  const ids = copies.map((copy) => copy.id);
  // One short index lookup (copyId, checkOut) per copy.
  const latest = await ctx.prisma.$queryRaw<CheckOut[]>`
    SELECT latest.*
    FROM unnest(${ids}::int[]) AS copy(id)
    CROSS JOIN LATERAL (
      SELECT "id", "attendeeId", "checkOut", "checkIn", "copyId", "submitted"
      FROM "CheckOut"
      WHERE "copyId" = copy.id
      ORDER BY "checkOut" DESC
      LIMIT 1
    ) latest`;
  const byCopy = new Map(latest.map((checkOut) => [checkOut.copyId, checkOut]));

  return copies.map((copy) => {
    const checkOut = byCopy.get(copy.id);
    return { ...copy, checkOuts: checkOut ? [checkOut] : [] };
  });
}

/** withLatestCheckOuts for the copies of several games, in one query. */
export async function withLatestCopyCheckOuts<
  G extends { copies: { id: number }[] },
>(games: G[], ctx: Context): Promise<G[]> {
  const copies = await withLatestCheckOuts(
    games.flatMap((game) => game.copies),
    ctx,
  );
  const byId = new Map(copies.map((copy) => [copy.id, copy]));

  return games.map((game) => ({
    ...game,
    copies: game.copies.map((copy) => byId.get(copy.id)!),
  }));
}
