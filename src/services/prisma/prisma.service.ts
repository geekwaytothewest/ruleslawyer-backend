import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Connections this task may open. Prod's database allows about 200, shared by
 * every task, and a deploy briefly doubles the tasks: 10 tasks use up to 160.
 * Check that before raising this or the maximum task count (backend.autoScaling
 * in ruleslawyer-infra).
 */
const MAX_CONNECTIONS = 8;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  constructor() {
    // Prisma 7 connects through a driver adapter instead of the bundled query
    // engine, so the connection string is read here (same DATABASE_URL the
    // engine used previously) and handed to the pg adapter. The adapter owns
    // its own connection pool, configured here.
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL,
      max: MAX_CONNECTIONS,
    });

    // Cover-art image blobs (Game.coverArt, Copy.coverArtOverride) are large
    // Bytes columns stored inline in the database. Omitting them globally keeps
    // every list/read query from pulling image bytes into memory and
    // serializing them into JSON responses — the source of the heavy memory
    // use on the game/copy read paths. The only callers that need the bytes are
    // the dedicated cover-art streaming endpoints, which re-include them with an
    // explicit `select` (which overrides this global omit). Writes are
    // unaffected: omit only changes the shape of read results.
    //
    // User.auth0Sub is omitted for a different reason: it's the account's
    // sign-in identity, and many routes return User rows (org and convention
    // user lists, attendee links). Filtering on it still works; only
    // JwtStrategy and UserService.bindAuth0Sub need it, and neither reads it.
    super({
      adapter,
      omit: {
        game: { coverArt: true },
        copy: { coverArtOverride: true },
        user: { auth0Sub: true },
      },
    });
  }

  async onModuleInit() {
    await this.$connect();
  }
}
