//jwt-auth.guard.ts
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrganizationService } from '../../services/organization/organization.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';

@Injectable()
export class OrganizationPermissionsGuard implements CanActivate {
  ctx: Context;

  constructor(
    private readonly organizationService: OrganizationService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  async canActivate(context: ExecutionContext) {
    const user = context.getArgByIndex(0).user?.user;
    const permissionId = context.getArgByIndex(0).params?.id;

    if (!user) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    if (!permissionId) {
      return false;
    }

    const permission =
      await this.prismaService.userOrganizationPermissions.findUnique({
        where: {
          id: Number(permissionId),
        },
      });

    if (!permission) {
      return false;
    }

    const orgId = permission.organizationId;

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
