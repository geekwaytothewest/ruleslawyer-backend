// src/authz/jwt.strategy.ts

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { passportJwtSecret } from 'jwks-rsa';
import { UserService } from '../../services/user/user.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { Context } from '../../services/prisma/context';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';

const M2M_SUB_SUFFIX = '@clients';

/**
 * Parses M2M_CLIENT_USERS ("<clientId>=<email>,<clientId>=<email>") into a
 * map from Auth0 client id to the email of the account that client acts as.
 * Malformed entries are skipped.
 */
export function parseM2mClientUsers(
  raw: string | undefined,
): Map<string, string> {
  const clients = new Map<string, string>();
  for (const entry of (raw ?? '').split(',')) {
    const parts = entry.split('=').map((part) => part.trim());
    if (parts.length === 2 && parts[0] && parts[1]) {
      clients.set(parts[0], parts[1]);
    }
  }
  return clients;
}

// Auth0 marks client-credentials (machine-to-machine) tokens with
// gty=client-credentials and a "<clientId>@clients" subject.
function isM2mToken(payload: any): boolean {
  return (
    payload.gty === 'client-credentials' ||
    (typeof payload.sub === 'string' && payload.sub.endsWith(M2M_SUB_SUFFIX))
  );
}

function m2mClientId(payload: any): string | undefined {
  if (typeof payload.azp === 'string' && payload.azp) {
    return payload.azp;
  }
  if (typeof payload.sub === 'string' && payload.sub.endsWith(M2M_SUB_SUFFIX)) {
    return payload.sub.slice(0, -M2M_SUB_SUFFIX.length) || undefined;
  }
  return undefined;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'gwJwt') {
  ctx: Context;
  m2mClientUsers: Map<string, string>;
  private readonly logger = new RuleslawyerLogger(JwtStrategy.name);

  constructor(
    private readonly userService: UserService,
    private readonly prismaService: PrismaService,
  ) {
    super({
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: `${process.env.AUTH0_ISSUER_URL}.well-known/jwks.json`,
      }),

      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      audience: process.env.AUTH0_AUDIENCE,
      issuer: `${process.env.AUTH0_ISSUER_URL}`,
      algorithms: ['RS256'],
    });

    this.ctx = {
      prisma: prismaService,
    };
    this.m2mClientUsers = parseM2mClientUsers(process.env.M2M_CLIENT_USERS);
  }

  async validate(payload: any) {
    if (isM2mToken(payload)) {
      return this.validateM2m(payload);
    }

    // Guards treat m2mClientId as "this is an app client"; only validateM2m
    // may set it, never a claim on a user's token.
    delete payload.m2mClientId;

    if (!payload.user_email) {
      throw new UnauthorizedException();
    }

    let user = await this.userService.user(
      {
        email: payload.user_email,
      },
      this.ctx,
    );

    if (!user) {
      // Bootstrap: the very first user to sign in becomes super admin. Check
      // for an empty table rather than `id === 1` — autoincrement ids can skip 1
      // after rolled-back inserts, deletes, or a restore, which would otherwise
      // leave the system with no super admin (or unable to ever re-bootstrap).
      const isFirstUser = (await this.userService.getUserCount(this.ctx)) === 0;

      user = await this.userService.createUser(
        {
          email: payload.user_email,
          name: payload.user_name,
        },
        this.ctx,
      );

      if (isFirstUser) {
        user = await this.userService.updateUser(
          {
            where: {
              id: user.id,
            },
            data: {
              superAdmin: true,
            },
          },
          this.ctx,
        );
      }
    }

    payload.user = user;

    return payload;
  }

  /**
   * Machine-to-machine tokens have no user of their own. The account each
   * client acts as comes from M2M_CLIENT_USERS, never from the token: an
   * Auth0 Action that copied an email from the token request let anyone with
   * a client secret act as any user. Unlisted clients are rejected.
   */
  private async validateM2m(payload: any) {
    const clientId = m2mClientId(payload);
    const email = clientId ? this.m2mClientUsers.get(clientId) : undefined;
    if (!email) {
      this.logger.warn(`Rejected M2M token from unlisted client=${clientId}`);
      throw new UnauthorizedException();
    }

    // No auto-provisioning here, so no first-user super-admin bootstrap
    // either. An org admin creates the account by adding its email to a
    // convention, which also grants it its role there.
    const user = await this.userService.user({ email }, this.ctx);
    if (!user) {
      this.logger.warn(`M2M client=${clientId} maps to an email with no user`);
      throw new UnauthorizedException();
    }
    if (user.superAdmin) {
      this.logger.error(
        `Rejected M2M client=${clientId}: it maps to super admin user=${user.id}`,
      );
      throw new UnauthorizedException();
    }

    payload.user_email = user.email;
    payload.user = user;
    payload.m2mClientId = clientId;

    return payload;
  }
}
