//jwt-auth.guard.ts
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  forwardRef,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { OrganizationService } from '../../services/organization/organization.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { CollectionService } from '../../services/collection/collection.service';
import { ConventionService } from '../../services/convention/convention.service';
import { collectionIdParam } from './collection-id-param';

@Injectable()
export class CollectionReadGuard implements CanActivate {
  ctx: Context;

  constructor(
    @Inject(forwardRef(() => ConventionService))
    @Inject(forwardRef(() => OrganizationService))
    private readonly conventionService: ConventionService,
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

    if (user.superAdmin) {
      return true;
    }

    const colId = collectionIdParam(request.params);

    if (colId === undefined) {
      return false;
    }

    const collection = await this.collectionService.collection(colId, this.ctx);
    const orgId = collection?.organizationId;

    if (!orgId) {
      return false;
    }

    const orgParam = request.params?.orgId;

    if (orgParam !== undefined && orgId !== Number(orgParam)) {
      return false;
    }

    if (collection?.public) {
      return true;
    }

    const cons: any = await this.conventionService.conventions(user, this.ctx);

    if (
      collection?.conventions?.filter(
        (c) => cons.filter((cn) => cn.id === c.conventionId).length > 0,
      ).length > 0
    ) {
      return true;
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

    if (
      org?.users?.filter(
        (u) => u.userId === user.id && (u.admin || u.librarian || u.readOnly),
      ).length > 0
    ) {
      return true;
    }

    return false;
  }
}
