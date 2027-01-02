import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Put,
  UseGuards,
} from '@nestjs/common';
import { parse } from 'csv-parse';
import { Context } from '../prisma/context';
import { Collection, Copy, DrawType, Prisma } from '@prisma/client';
import { CopyService } from '../copy/copy.service';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import { gameNameSearchClauses } from '../../utils/game-name-search';
import { gameListOmit, listedCopyGameSelect } from '../../utils/game-list';
import { withLatestCopyCheckOuts } from '../../utils/latest-check-outs';
import { collectionListInclude } from '../../utils/collection-include';
import { ShortCache } from '../../utils/short-cache';

// Upper bound on games returned per page by collectionCopiesByGames, including
// when no/invalid limit is supplied. Without a bound, Prisma fetches every game
// in the collection with its nested copies/checkOuts, producing a payload too
// large for JSON.stringify to serialize (RangeError: Invalid string length).
const MAX_COLLECTION_GAMES_LIMIT = 500;

// At a convention, hundreds of phones poll the same few pages of a collection.
// The entry limit bounds memory: a page can hold 500 games with their copies.
const COPIES_BY_GAMES_CACHE_MS = 10_000;
const COPIES_BY_GAMES_CACHE_ENTRIES = 50;

@Injectable()
export class CollectionService {
  constructor(private readonly copyService: CopyService) {}

  private readonly logger = new RuleslawyerLogger(CollectionService.name);

  private readonly copiesByGamesCache = new ShortCache<any>(
    COPIES_BY_GAMES_CACHE_MS,
    COPIES_BY_GAMES_CACHE_ENTRIES,
  );

  async collection(id: number, ctx: Context): Promise<any> {
    const query: Prisma.CollectionFindUniqueArgs = {
      where: { id: Number(id) },
      include: {
        ...collectionListInclude,
        conventions: true,
      },
    };

    return await ctx.prisma.collection.findUnique(query);
  }

  /**
   * One page of a collection's games, with their copies and each copy's latest
   * checkout. Pages without a filter may be up to 10 seconds old, and are
   * shared between callers; `fresh` skips that, for a caller that just made a
   * change. The result is the same for everyone who may read the collection,
   * so it must never include anything specific to the caller.
   */
  async collectionCopiesByGames(
    id: number,
    limit: number,
    filter: string,
    ctx: Context,
    page?: number,
    fresh = false,
  ) {
    // Always bound the page size; a numeric limit is clamped to the cap,
    // anything missing/invalid falls back to the cap itself.
    const requested = Number(limit);
    const pageSize =
      limit && !Number.isNaN(requested)
        ? Math.min(requested, MAX_COLLECTION_GAMES_LIMIT)
        : MAX_COLLECTION_GAMES_LIMIT;

    // 1-based page number; missing/invalid/below 1 means the first page.
    const requestedPage = Number(page);
    const currentPage =
      page && !Number.isNaN(requestedPage) && requestedPage >= 1
        ? Math.floor(requestedPage)
        : 1;

    const load = () =>
      this.loadCopiesByGames(Number(id), filter, pageSize, currentPage, ctx);

    // Searches vary too much to be worth keeping, and would push out the pages
    // that everyone shares.
    return filter
      ? load()
      : this.copiesByGamesCache.get(
          `${Number(id)}:${pageSize}:${currentPage}`,
          load,
          fresh,
        );
  }

  private async loadCopiesByGames(
    id: number,
    filter: string,
    pageSize: number,
    currentPage: number,
    ctx: Context,
  ) {
    const query: Prisma.CollectionFindUniqueArgs = {
      where: {
        id: id,
      },
    };

    const collection: any = await ctx.prisma.collection.findUnique(query);

    const gameQuery: Prisma.GameFindManyArgs = {
      omit: gameListOmit,
      include: {
        copies: {
          include: {
            game: listedCopyGameSelect,
          },
          where: {
            collectionId: id,
          },
        },
      },
      where: {
        copies: {
          some: {
            collectionId: id,
          },
        },
      },
      orderBy: {
        name: 'asc',
      },
    };

    if (filter) {
      gameQuery.where = {
        AND: [
          {
            OR: gameNameSearchClauses(filter),
          },
          {
            copies: {
              some: {
                collectionId: id,
              },
            },
          },
        ],
      };
    }

    gameQuery.take = pageSize;
    gameQuery.skip = (currentPage - 1) * pageSize;

    const [games, total] = await ctx.prisma.$transaction([
      ctx.prisma.game.findMany(gameQuery),
      ctx.prisma.game.count({ where: gameQuery.where }),
    ]);

    collection.games = await withLatestCopyCheckOuts(games as any[], ctx);
    collection.total = total;
    collection.page = currentPage;
    collection.pageSize = pageSize;
    collection.totalPages = Math.ceil(total / pageSize);
    collection.hasMore = currentPage * pageSize < total;

    return collection;
  }

  async collectionsByOrgWithCopies(orgId: number, ctx: Context) {
    this.logger.log(`Getting collections for orgId=${orgId}`);
    return await ctx.prisma.collection.findMany({
      where: {
        organizationId: orgId,
      },
      include: {
        copies: {
          include: {
            checkOuts: {
              include: {
                attendee: true,
              },
              orderBy: {
                checkOut: 'desc',
              },
            },
            collection: true,
            game: true,
          },
        },
        _count: true,
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  async collectionsByOrgAndConWithCopies(
    orgId: number,
    conId: number,
    ctx: Context,
  ) {
    this.logger.log(
      `Getting collections for orgId=${orgId} and conId=${conId}`,
    );
    return await ctx.prisma.collection.findMany({
      where: {
        organizationId: orgId,
        conventions: {
          some: {
            conventionId: conId,
          },
        },
      },
      include: {
        copies: {
          include: {
            checkOuts: {
              include: {
                attendee: true,
              },
              orderBy: {
                checkOut: 'desc',
              },
            },
            collection: true,
            game: true,
          },
        },
        _count: true,
      },
      orderBy: {
        name: 'asc',
      },
    });
  }

  async collectionsByOrg(orgId: number, ctx: Context) {
    this.logger.log(`Getting collections for orgId=${orgId}`);
    return await ctx.prisma.collection.findMany({
      where: {
        organizationId: orgId,
      },
      include: collectionListInclude,
      orderBy: {
        name: 'asc',
      },
    });
  }

  async createCollection(
    orgId: number,
    conId: number | undefined,
    name: string,
    allowWinning: boolean,
    ctx: Context,
    prizeType?: DrawType | null,
  ) {
    try {
      this.logger.log(
        `Creating collection with name=${name}, orgId=${orgId}, allowWinning=${allowWinning}`,
      );
      return await ctx.prisma.collection.create({
        data: {
          name: name,
          organizationId: Number(orgId),
          allowWinning: allowWinning,
          prizeType,
          ...(conId !== undefined && {
            conventions: {
              create: {
                convention: { connect: { id: Number(conId) } },
              },
            },
          }),
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to create collection with name=${name}, orgId=${orgId}, allowWinning=${allowWinning}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  async updateCollection(
    id: number,
    name: string,
    allowWinning: boolean,
    ctx: Context,
    prizeType?: DrawType | null,
  ) {
    try {
      this.logger.log(
        `Updating collection with name=${name}, id=${id}, allowWinning=${allowWinning}`,
      );
      if (prizeType !== undefined) {
        await this.checkPrizeTypeChange(id, prizeType, ctx);
      }
      return await ctx.prisma.collection.update({
        where: {
          id: id,
        },
        data: {
          name: name,
          allowWinning: allowWinning,
          prizeType,
        },
      });
    } catch (ex) {
      this.logger.error(
        `Failed to update collection with name=${name}, id=${id}, allowWinning=${allowWinning}, ex=${ex}`,
      );
      return Promise.reject(ex);
    }
  }

  /** A certified draw is final, so the type it was drawn as is too. */
  private async checkPrizeTypeChange(
    id: number,
    prizeType: DrawType | null,
    ctx: Context,
  ) {
    const certified = await ctx.prisma.collection.findFirst({
      where: { id, draws: { some: { certifiedAt: { not: null } } } },
      select: { prizeType: true },
    });

    if (certified && certified.prizeType !== prizeType) {
      throw new ConflictException(
        "the prize type can't be changed once a draw is certified",
      );
    }
  }

  async importCollection(
    orgId: number,
    fields: any,
    csvData: Buffer,
    ctx: Context,
  ) {
    const promise = new Promise(async (resolve, reject) => {
      try {
        this.logger.log(`Importing collection for orgId=${orgId}`);
        if (!fields?.name) {
          this.logger.error(`Missing name, ${JSON.stringify(fields)}`);
          return reject(new BadRequestException('missing name'));
        }

        if (fields?.type !== undefined) {
          if (
            // I think this might want to be an || rather than an &&
            fields?.type.value !== 'Door Prizes' &&
            fields?.type.value !== 'Play and Win'
          ) {
            this.logger.error(
              `Invalid collection type, ${JSON.stringify(fields)}`,
            );
            return reject(new BadRequestException('invalid type'));
          }

          if (!fields?.conventionId) {
            this.logger.error(
              `Missing conventionId, ${JSON.stringify(fields)}`,
            );
            return reject(new BadRequestException('missing convention id'));
          }
        }

        const prizeType: DrawType | null = fields?.prizeType?.value || null;

        if (prizeType && !Object.values(DrawType).includes(prizeType)) {
          this.logger.error(`Invalid prize type, prizeType=${prizeType}`);
          return reject(new BadRequestException('invalid prize type'));
        }

        let collection: Collection | null = null;

        try {
          this.logger.log(
            `Creating collection with name=${fields?.name.value} for orgId=${orgId}, allowWinning=${fields?.allowWinning?.value}`,
          );
          collection = await ctx.prisma.collection.create({
            data: {
              name: fields.name.value,
              organizationId: Number(orgId),
              allowWinning:
                fields?.allowWinning?.value === 'true' ? true : false,
              prizeType,
            },
          });
        } catch (ex) {
          if (ex instanceof Prisma.PrismaClientKnownRequestError) {
            switch (ex.code) {
              case 'P2002':
                this.logger.error(
                  `Failed to import collection for orgId=${orgId}; a collection already exists with that name`,
                );
                return reject(
                  new ConflictException(
                    'a collection already exists with that name',
                  ),
                );
            }
          }

          this.logger.error(
            `Failed to import collection for orgId=${orgId}, ex=${ex}`,
          );
          return reject(ex.message);
        }

        if (!collection) {
          this.logger.error(
            `Attempted to create collection for orgId=${orgId}; creation failed`,
          );
          return reject(
            new InternalServerErrorException('could not create collection'),
          );
        }

        this.logger.log(
          `Uploading copies for orgId=${orgId}, collectionId=${collection.id}`,
        );
        const copies = await this.uploadCopies(
          orgId,
          collection.id,
          csvData,
          ctx,
        );

        return resolve(copies);
      } catch (ex) {
        this.logger.log(`Importing collection for orgId=${orgId}, ex=${ex}`);
        return reject(ex);
      }
    });

    return promise;
  }

  async deleteCollection(id: number, ctx: Context) {
    try {
      const conventions = await ctx.prisma.convention.count({
        where: {
          collections: {
            some: {
              collectionId: id,
            },
          },
        },
      });

      if (conventions) {
        return 'cannot delete a collection tied to a convention';
      }

      const copies = await ctx.prisma.copy.findMany({
        where: {
          collection: {
            id: Number(id),
          },
        },
        include: {
          collection: {},
        },
      });

      if (copies) {
        for (const c of copies) {
          await ctx.prisma.copy.delete({
            where: {
              id: c.id,
            },
          });
        }
      }

      await ctx.prisma.collection.delete({ where: { id: Number(id) } });

      return 'deleted';
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async uploadCopies(
    orgId: number,
    collId: number,
    csvData: Buffer,
    ctx: Context,
  ) {
    const promise = new Promise(async (resolve, reject) => {
      try {
        this.logger.log(
          `Uploading copies for orgId=${orgId}, collId=${collId}`,
        );
        this.logger.log(`Getting collection with collId=${collId}`);

        const collection = await ctx.prisma.collection.findUnique({
          where: {
            id: Number(collId),
          },
        });

        // Copies and any new games are created in orgId, so the collection
        // must be one of that org's. The routes' guards check this too, but
        // this method takes the two ids separately, so it checks them itself.
        if (!collection) {
          this.logger.error(`Collection with collId=${collId} not found`);
          return reject(new NotFoundException('collection not found'));
        }

        if (collection.organizationId !== Number(orgId)) {
          this.logger.error(
            `Collection with collId=${collId} does not belong to orgId=${orgId}`,
          );
          return reject(
            new ForbiddenException(
              'collection does not belong to this organization',
            ),
          );
        }

        if (collection.archived) {
          this.logger.error(`Collection with collId=${collId} is archived`);
          return reject(new BadRequestException('collection is archived'));
        }

        let importCount = 0;

        parse(csvData, { delimiter: ',' }, async (error, records) => {
          if (error) {
            this.logger.error(`csv could not be parsed`);
            return reject(new BadRequestException('invalid csv file'));
          }

          for (const r of records) {
            let newCopy: Copy | null = null;

            try {
              this.logger.log(`Creating copy with record=${r}`);
              newCopy = await this.copyService.createCopy(
                {
                  barcodeLabel: r[1],
                  barcode: '*' + r[1].padStart(5, '0') + '*',
                  game: {
                    connectOrCreate: {
                      create: {
                        name: r[0],
                        organizationId: Number(orgId),
                        maxPlayers: Number(r[2]),
                      },
                      where: {
                        organizationId_name: {
                          organizationId: Number(orgId),
                          name: r[0],
                        },
                      },
                    },
                  },
                  dateAdded: new Date(),
                  winnable: collection?.allowWinning,
                  collection: {
                    connect: {
                      id: Number(collection?.id),
                    },
                  },
                  organization: {
                    connect: {
                      id: Number(orgId),
                    },
                  },
                },
                ctx,
              );

              importCount++;
            } catch (ex) {
              this.logger.error(
                `Failed to create copy with record=${r}; continuing to create remaining copies`,
              );
            }

            // No copy means no game to update.
            if (!newCopy) continue;

            // This callback isn't awaited by anything, so an error that
            // escaped it would be an unhandled rejection and end the process.
            try {
              // Check for an update to maxPlayers for the game
              const gameToUpdate = await ctx.prisma.game.findUnique({
                where: {
                  id: newCopy.gameId,
                },
              });

              if (gameToUpdate?.maxPlayers != Number(r[2])) {
                this.logger.log(
                  `Updating game with id=${newCopy.gameId} with maxPlayers=${r[2]}`,
                );
                await ctx.prisma.game.update({
                  where: {
                    id: newCopy.gameId,
                  },
                  data: {
                    maxPlayers: Number(r[2]),
                  },
                });
              }
            } catch (ex) {
              this.logger.error(
                `Failed to update game with id=${newCopy.gameId} with maxPlayers=${r[2]}`,
              );
            }
          }

          this.logger.log(
            `Created ${importCount} copies in collection with collectionId=${collection?.id}`,
          );
          return resolve({
            collectionId: collection?.id,
            importCount: importCount,
          });
        });
      } catch (ex) {
        this.logger.error(
          `Failed to upload copies for orgId=${orgId}, collId=${collId}, ex=${ex}`,
        );
        return reject(ex);
      }
    });

    return promise;
  }

  async archiveCollection(id: number, ctx: Context) {
    try {
      return await ctx.prisma.collection.update({
        where: {
          id: id,
        },
        data: {
          archived: true,
        },
      });
    } catch (ex) {
      this.logger.error(`Failed to archive collection with id=${id}, ex=${ex}`);
      return Promise.reject(ex);
    }
  }
}
