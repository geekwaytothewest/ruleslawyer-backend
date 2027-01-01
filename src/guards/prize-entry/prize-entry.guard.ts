import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma/prisma.service';
import { Context } from '../../services/prisma/context';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';

@Injectable()
export class PrizeEntryGuard implements CanActivate {
  ctx: Context;

  constructor(
    private readonly conventionService: ConventionService,
    private readonly prismaService: PrismaService,
    private readonly organizationService: OrganizationService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  async canActivate(context: ExecutionContext) {
    const request = context.getArgByIndex(0);
    const user = request.user?.user;
    let organizationId = request.params?.id;
    const conventionId = request.params?.conId;

    if (!user) {
      return false;
    }

    // Record which authority let the caller in so handlers can narrow what an
    // attendee may touch. Anything other than 'staff' (including absent) must
    // be treated as attendee-only, so a missing label fails closed.
    request.prizeEntryRole = undefined;

    if (user.superAdmin) {
      request.prizeEntryRole = 'staff' satisfies PrizeEntryRole;
      return true;
    }

    if (!organizationId) {
      organizationId = context.getArgByIndex(0).params?.orgId;
    }

    if (!organizationId) {
      return false;
    }

    if (!conventionId) {
      return false;
    }

    const convention = await this.conventionService.conventionWithUser(
      {
        id: Number(conventionId),
      },
      user.id,
      this.ctx,
    );

    if (convention?.organizationId !== Number(organizationId)) {
      return false;
    }

    const conUsers =
      convention?.users?.filter((u) => u.userId === user.id) ?? [];

    if (conUsers.some((u) => u.admin || u.librarian || u.kiosk)) {
      request.prizeEntryRole = 'staff' satisfies PrizeEntryRole;
      return true;
    }

    // Org-level staff is checked before falling back to the convention
    // attendee role, so someone who is both is treated as staff.
    const organization = await this.organizationService.organizationWithUser(
      {
        id: Number(organizationId),
      },
      user.id,
      this.ctx,
    );

    if (organization?.ownerId === user.id) {
      request.prizeEntryRole = 'staff' satisfies PrizeEntryRole;
      return true;
    }

    const orgUsers = organization?.users?.filter(
      (u) => u.userId === user.id && (u.admin || u.librarian || u.kiosk),
    );

    if (orgUsers && orgUsers.length > 0) {
      request.prizeEntryRole = 'staff' satisfies PrizeEntryRole;
      return true;
    }

    if (conUsers.some((u) => u.attendee)) {
      request.prizeEntryRole = 'attendee' satisfies PrizeEntryRole;
      return true;
    }

    return false;
  }
}

export type PrizeEntryRole = 'staff' | 'attendee';

/**
 * The user id to restrict prize-entry access to, given a request that passed
 * PrizeEntryGuard: undefined for staff, the caller's own id otherwise. Fails
 * closed: a request the guard didn't label is treated as attendee-only.
 */
export function prizeEntryAttendeeUserId(request: any): number | undefined {
  if (request?.prizeEntryRole === 'staff') {
    return undefined;
  }
  // -1 matches no user, so a request with no resolved user id sees nothing
  // rather than everything.
  return request?.user?.user?.id ?? -1;
}
