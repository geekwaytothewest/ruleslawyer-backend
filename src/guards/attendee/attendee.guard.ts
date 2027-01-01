import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { PrismaService } from '../../services/prisma/prisma.service';
import { Context } from '../../services/prisma/context';
import { ConventionService } from '../../services/convention/convention.service';
import { OrganizationService } from '../../services/organization/organization.service';
import { AttendeeService } from '../../services/attendee/attendee.service';

/**
 * Reading an attendee's whole record is for admins of the convention or its
 * organization, and the attendee. It holds their legal name, email and linked
 * account, so librarians and kiosks, often on shared devices, can't.
 */
@Injectable()
export class AttendeeGuard implements CanActivate {
  ctx: Context;

  constructor(
    private readonly attendeeService: AttendeeService,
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
    const id = context.getArgByIndex(0).params?.id;

    const attendee = await this.attendeeService.attendee(
      {
        id: Number(id),
      },
      this.ctx,
    );

    if (!attendee) {
      return false;
    }

    if (user.superAdmin) {
      return true;
    }

    if (user.id === attendee.userId) {
      return true;
    }

    const convention = await this.conventionService.conventionWithUser(
      {
        id: Number(attendee.conventionId),
      },
      user.id,
      this.ctx,
    );

    const users = convention?.users?.filter(
      (u) => u.userId === user.id && u.admin,
    );

    if (users && users.length > 0) {
      return true;
    }

    const organization = await this.organizationService.organizationWithUser(
      {
        id: Number(convention?.organizationId),
      },
      user.id,
      this.ctx,
    );

    if (organization?.ownerId === user.id) {
      return true;
    }

    const orgUsers = organization?.users?.filter(
      (u) => u.userId === user.id && u.admin,
    );

    if (orgUsers && orgUsers.length > 0) {
      return true;
    }

    return false;
  }
}
