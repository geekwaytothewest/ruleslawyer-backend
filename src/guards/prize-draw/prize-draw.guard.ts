import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';

/**
 * Gates the full Play and Win plays and games lists. Attendees must not see
 * them (play counts show which games have the fewest entrants), so a person
 * needs an admin role: super admin, convention admin, or the organization's
 * owner or admin. The prize picker, an app client (JwtStrategy marks it with
 * m2mClientId), gets in with any role at the convention; it is given only
 * the attendee role.
 */
@Injectable()
export class PrizeDrawGuard implements CanActivate {
  ctx: Context;

  constructor(
    private readonly conventionService: ConventionService,
    private readonly organizationService: OrganizationService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  async canActivate(context: ExecutionContext) {
    const request = context.getArgByIndex(0);
    const user = request.user?.user;
    const orgId = Number(request.params?.orgId);
    const conId = Number(request.params?.conId);

    if (!user || !orgId || !conId) {
      return false;
    }

    // The handlers load the organization's data by :orgId, so the convention
    // has to belong to it.
    const con = await this.conventionService.conventionWithUser(
      { id: conId },
      user.id,
      this.ctx,
    );
    if (!con || con.organizationId !== orgId) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    const conRole = con.users?.find((u) => u.userId === user.id);

    if (request.user.m2mClientId) {
      return Boolean(
        conRole &&
        (conRole.admin ||
          conRole.geekGuide ||
          conRole.librarian ||
          conRole.attendee ||
          conRole.kiosk),
      );
    }

    if (conRole?.admin) {
      return true;
    }

    const org = await this.organizationService.organizationWithUser(
      { id: orgId },
      user.id,
      this.ctx,
    );

    return Boolean(
      org &&
      (org.ownerId === user.id ||
        org.users?.some((u) => u.userId === user.id && u.admin)),
    );
  }
}
