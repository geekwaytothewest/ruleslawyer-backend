import { Prisma } from '@prisma/client';

/**
 * What collections are listed with. Anyone who can read a collection gets this,
 * but only admins may know of a draw before it is certified, so provisional
 * draws are left out and draws aren't counted.
 */
export const collectionListInclude = {
  _count: { select: { copies: true, conventions: true } },
  draws: {
    where: { certifiedAt: { not: null }, voidedAt: null },
    select: { certifiedAt: true },
  },
} satisfies Prisma.CollectionInclude;
