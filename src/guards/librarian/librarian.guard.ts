import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';

/**
 * Library staff (admin / librarian) access to the librarian routes.
 *
 * Every route carries a convention (`:conId`). The caller must be an admin or
 * librarian of it or of its organization, or own the organization. These are
 * the same people CheckOutGuard lets in, without the organization in the route.
 */
@Injectable()
export class LibrarianGuard implements CanActivate {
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

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.getArgByIndex(0);
    const user = request.user?.user;
    const conventionId = Number(request.params?.conId);

    if (!user) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    if (!Number.isInteger(conventionId)) {
      return false;
    }

    const isStaff = (u: any) =>
      u.userId === user.id && (u.admin || u.librarian);

    const convention = await this.conventionService.conventionWithUser(
      { id: conventionId },
      user.id,
      this.ctx,
    );

    if (!convention) {
      return false;
    }

    if (convention.users?.some(isStaff)) {
      return true;
    }

    const organization = await this.organizationService.organizationWithUser(
      { id: convention.organizationId },
      user.id,
      this.ctx,
    );

    if (!organization) {
      return false;
    }

    return (
      organization.ownerId === user.id ||
      (organization.users?.some(isStaff) ?? false)
    );
  }
}
