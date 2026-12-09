/**
 * The collection a collection-guarded route is about.
 *
 * Routes name it `:colId`, `:collId` (the legacy upload and exportPlays
 * routes), or `:id` on the collection controller's own `:id/...` routes. The
 * named params win: on a route that also has an `:id`, that `:id` is something
 * else (such as the organization), and guarding it would let the handler
 * write to a collection the guard never looked at.
 *
 * Returns undefined when the id is missing or not an integer, so the guard
 * denies without a lookup instead of handing Prisma a NaN.
 */
export function collectionIdParam(
  params: Record<string, unknown> | undefined,
): number | undefined {
  const raw = params?.colId ?? params?.collId ?? params?.id;

  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }

  const id = Number(raw);

  return Number.isInteger(id) ? id : undefined;
}
