import { ConflictException, Injectable } from '@nestjs/common';
import { Organization, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { Context } from '../prisma/context';

@Injectable()
export class OrganizationService {
  constructor(private readonly prisma: PrismaService) {}

  async organization(
    organizationWhereUniqueInput: Prisma.OrganizationWhereUniqueInput,
    ctx: Context,
  ): Promise<Organization | null> {
    try {
      return await ctx.prisma.organization.findUnique({
        where: organizationWhereUniqueInput,
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async allOrganizations(ctx: Context): Promise<Organization[] | null> {
    try {
      return await ctx.prisma.organization.findMany();
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  /**
   * An organization with the given user's role in it, for guards: `users` is
   * that one row, or empty. Its owner has no row, so check ownerId as well.
   */
  async organizationWithUser(
    organizationWhereUniqueInput: Prisma.OrganizationWhereUniqueInput,
    userId: number,
    ctx: Context,
  ): Promise<any> {
    try {
      return await ctx.prisma.organization.findUnique({
        where: organizationWhereUniqueInput,
        select: {
          id: true,
          ownerId: true,
          users: { where: { userId } },
        },
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async organizationByOwner(id: number, ctx: Context): Promise<any> {
    try {
      return await ctx.prisma.organization.findMany({
        where: {
          ownerId: id,
        },
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async organizationWithCollections(
    organizationWhereUniqueInput: Prisma.OrganizationWhereUniqueInput,
    ctx: Context,
  ): Promise<any> {
    try {
      return await ctx.prisma.organization.findUnique({
        where: organizationWhereUniqueInput,
        include: {
          collections: true,
        },
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }

  async createOrganization(
    name: string,
    ownerId: number,
    ctx: Context,
  ): Promise<Organization> {
    try {
      return await ctx.prisma.organization.create({
        data: {
          name: name,
          ownerId: ownerId,
        },
      });
    } catch (ex) {
      // P2002: Organization.name is unique.
      if (
        ex instanceof Prisma.PrismaClientKnownRequestError &&
        ex.code === 'P2002'
      ) {
        throw new ConflictException(
          `An organization named "${name}" already exists.`,
        );
      }
      return Promise.reject(ex);
    }
  }

  async addUserByEmail(
    organizationId: number,
    email: string,
    permissions: {
      admin: boolean;
      geekGuide: boolean;
      librarian: boolean;
      kiosk: boolean;
      readOnly: boolean;
    },
    ctx: Context,
  ) {
    try {
      let user = await ctx.prisma.user.findUnique({
        where: { email },
      });

      if (!user) {
        user = await ctx.prisma.user.create({
          data: {
            email,
          },
        });
      }

      return await ctx.prisma.userOrganizationPermissions.create({
        data: {
          userId: user.id,
          organizationId: Number(organizationId),
          admin: permissions.admin,
          geekGuide: permissions.geekGuide,
          librarian: permissions.librarian,
          kiosk: permissions.kiosk,
          readOnly: permissions.readOnly,
        },
      });
    } catch (ex) {
      return Promise.reject(ex);
    }
  }
}
