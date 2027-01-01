import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConventionService } from '../../services/convention/convention.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { OrganizationService } from '../../services/organization/organization.service';

/**
 * Gates what a convention's self-service kiosk does. Allows the kiosk role on
 * the convention or its organization, and the admins who can already do the
 * same things from the dashboard.
 */
@Injectable()
export class ConventionKioskGuard implements CanActivate {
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
    const conId = Number(request.params?.id ?? request.params?.conId);

    if (!user) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    if (!conId) {
      return false;
    }

    const con = await this.conventionService.conventionWithUser(
      { id: conId },
      user.id,
      this.ctx,
    );

    if (!con) {
      return false;
    }

    if (con.users?.some((u) => u.userId === user.id && (u.admin || u.kiosk))) {
      return true;
    }

    const org = await this.organizationService.organizationWithUser(
      { id: con.organizationId },
      user.id,
      this.ctx,
    );

    return Boolean(
      org &&
      (org.ownerId === user.id ||
        org.users?.some((u) => u.userId === user.id && (u.admin || u.kiosk))),
    );
  }
}
