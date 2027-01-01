import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma/prisma.service';
import { Context } from '../../services/prisma/context';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';

/**
 * Staff (admin / librarian) access to check-out and check-in routes.
 *
 * Every route carries an org (`:id` or `:orgId`) and a convention (`:conId`);
 * the convention must belong to the org and the caller must be staff there.
 *
 * Routes that also take a collection (`:colId`, the dashboard's
 * `organization/:id/con/:conId/col/:colId/...` routes) look copies up by
 * (collectionId, barcode), so the collection must belong to that org and be
 * attached to that convention, or a caller could reach another org's copies.
 * Legacy routes take no collection: they resolve copies by
 * (organizationId, barcode/label) and attendees by conventionId, both of which
 * this guard has already tied to the caller, so there is nothing more to check.
 */
@Injectable()
export class CheckOutGuard implements CanActivate {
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
    const user = context.getArgByIndex(0).user?.user;
    let organizationId = context.getArgByIndex(0).params?.id;
    const conventionId = context.getArgByIndex(0).params?.conId;

    if (!user) {
      return false;
    }

    if (user.superAdmin) {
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

    // Only the dashboard routes carry a collection; see the class comment.
    const collectionId = context.getArgByIndex(0).params?.colId;
    if (collectionId !== undefined) {
      if (Number.isNaN(Number(collectionId))) {
        return false;
      }

      const collection = await this.ctx.prisma.collection.findUnique({
        where: { id: Number(collectionId) },
        select: {
          organizationId: true,
          archived: true,
          conventions: { select: { conventionId: true } },
        },
      });

      if (
        !collection ||
        collection.archived ||
        collection.organizationId !== Number(organizationId) ||
        !collection.conventions.some(
          (c) => c.conventionId === Number(conventionId),
        )
      ) {
        return false;
      }
    }

    const users = convention?.users?.filter(
      (u) => u.userId === user.id && (u.admin || u.librarian),
    );

    if (users && users.length > 0) {
      return true;
    }

    const organization = await this.organizationService.organizationWithUser(
      {
        id: Number(organizationId),
      },
      user.id,
      this.ctx,
    );

    if (organization?.ownerId === user.id) {
      return true;
    }

    const orgUsers = organization?.users?.filter(
      (u) => u.userId === user.id && (u.admin || u.librarian),
    );

    if (orgUsers && orgUsers.length > 0) {
      return true;
    }

    return false;
  }
}
