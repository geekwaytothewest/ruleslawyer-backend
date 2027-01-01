//jwt-auth.guard.ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrganizationService } from '../../services/organization/organization.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { ConventionService } from '../../services/convention/convention.service';

@Injectable()
export class OrganizationAdminGuard implements CanActivate {
  ctx: Context;

  constructor(
    private readonly organizationService: OrganizationService,
    private readonly conventionService: ConventionService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  async canActivate(context: ExecutionContext) {
    const user = context.getArgByIndex(0).user?.user;
    let orgId = context.getArgByIndex(0).params?.id;
    const conId = context.getArgByIndex(0).params?.conId;

    if (!user) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    if (!orgId) {
      orgId = context.getArgByIndex(0).params?.orgId;
    }

    if (!orgId) {
      orgId = context.getArgByIndex(0).body?.organizationId;
    }

    if (conId) {
      const convention = await this.conventionService.convention(
        { id: Number(conId) },
        this.ctx,
      );

      if (orgId && Number(orgId) !== convention?.organizationId) {
        return false;
      }

      orgId = convention?.organizationId;
    }

    if (!orgId) {
      return false;
    }

    const orgWithUsers = Prisma.validator<Prisma.OrganizationDefaultArgs>()({
      include: { users: true },
    });

    type OrgWithUsers = Prisma.OrganizationGetPayload<typeof orgWithUsers>;

    const org: OrgWithUsers =
      await this.organizationService.organizationWithUser(
        {
          id: Number(orgId),
        },
        user.id,
        this.ctx,
      );

    if (org?.ownerId == user.id) {
      return true;
    }

    if (org?.users?.filter((u) => u.userId === user.id && u.admin).length > 0) {
      return true;
    }

    return false;
  }
}
