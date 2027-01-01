import { Prisma } from '@prisma/client';

/**
 * Leaves out what lists of games don't show. Phones refetch these lists every
 * minute, and the long text was most of each response. GET /game/:id has
 * everything.
 */
export const gameListOmit = {
  shortDescription: true,
  longDescription: true,
  designer: true,
  artist: true,
  publisher: true,
} satisfies Prisma.GameOmit;

/**
 * The game on each copy in a list. Only its name is used, for editing the
 * copy; the rest is on the game that the copy is listed under.
 */
export const listedCopyGameSelect = {
  select: { id: true, name: true },
} satisfies Prisma.GameDefaultArgs;
