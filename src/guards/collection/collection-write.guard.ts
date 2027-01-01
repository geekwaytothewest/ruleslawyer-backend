import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { OrganizationService } from '../../services/organization/organization.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { CollectionService } from '../../services/collection/collection.service';
import { collectionIdParam } from './collection-id-param';

/**
 * Write access to a collection: superAdmins, plus the owner and admins of the
 * organization that owns it. Archived collections are read-only for everyone.
 *
 * A route that also names an organization (`:orgId`) checks the caller against
 * that org in another guard, and its handler writes into it (new copies and
 * games are tagged with it). So the collection must belong to that same org,
 * or the write would cross orgs. That holds for superAdmins too, since a
 * mismatched pair is a malformed request whoever sends it.
 */
@Injectable()
export class CollectionWriteGuard implements CanActivate {
  ctx: Context;

  constructor(
    private readonly organizationService: OrganizationService,
    private readonly prismaService: PrismaService,
    private readonly collectionService: CollectionService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  async canActivate(context: ExecutionContext) {
    const request = context.getArgByIndex(0);
    const user = request?.user?.user;

    if (!user) {
      return false;
    }

    const colId = collectionIdParam(request.params);

    if (colId === undefined) {
      return false;
    }

    const collection = await this.collectionService.collection(colId, this.ctx);

    if (!collection || collection.archived) {
      return false;
    }

    const orgParam = request.params?.orgId;

    if (
      orgParam !== undefined &&
      collection.organizationId !== Number(orgParam)
    ) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    if (!collection.organizationId) {
      return false;
    }

    const org = await this.organizationService.organizationWithUser(
      { id: collection.organizationId },
      user.id,
      this.ctx,
    );

    if (org?.ownerId === user.id) {
      return true;
    }

    return (
      org?.users?.some((u: any) => u.userId === user.id && u.admin) ?? false
    );
  }
}
