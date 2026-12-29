import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Delete,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOkResponse } from '@nestjs/swagger';
import { UserOrganizationPermissions } from '@prisma/client';
import { UserOrganizationPermissionsEntity } from '../../common/entities/user-organization-permissions.entity';
import { UserOrganizationPermissionsWithUserEntity } from '../../common/entities/permission-with-relations.entity';
import { CreateOrganizationPermissionDto } from './dto/create-organization-permission.dto';
import { UpdateOrganizationPermissionDto } from './dto/update-organization-permission.dto';
import { AddUserToOrganizationDto } from './dto/add-user-to-organization.dto';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { OrganizationWriteGuard } from '../../guards/organization/organization-write.guard';
import { UserOrganizationPermissionsService } from '../../services/user-organization-permissions/user-organization-permissions.service';
import { Context } from '../../services/prisma/context';
import { PrismaService } from '../../services/prisma/prisma.service';
import { UserGuard } from '../../guards/user/user.guard';
import { User } from '../../modules/authz/user.decorator';
import { OrganizationPermissionsSelfUpdateGuard } from '../../guards/permissions/organization-permissions-self-update.guard';
import { OrganizationPermissionsGuard } from '../../guards/permissions/organization-permissions.guard';
import { OrganizationReadGuard } from '../../guards/organization/organization-read.guard';
import { OrganizationAdminGuard } from '../../guards/organization/organization-admin.guard';
import { OrganizationService } from '../../services/organization/organization.service';

@ApiTags('user-organization-permissions')
@ApiBearerAuth('jwt')
@Controller()
export class UserOrganizationPermissionsController {
  ctx: Context;

  constructor(
    private readonly userOrganizationPermissionsService: UserOrganizationPermissionsService,
    private readonly organizationService: OrganizationService,
    private readonly prismaService: PrismaService,
  ) {
    this.ctx = {
      prisma: prismaService,
    };
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({ type: UserOrganizationPermissionsEntity, isArray: true })
  @Get(':id')
  async getUserOrganizationPermissions(
    @Param('id') id: string,
    @User() user: any,
  ): Promise<UserOrganizationPermissions[]> {
    return this.userOrganizationPermissionsService.userOrganizationPermissionsWithOwned(
      id,
      user,
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, OrganizationReadGuard)
  @ApiOkResponse({
    type: UserOrganizationPermissionsWithUserEntity,
    isArray: true,
  })
  @Get('organization/:id')
  async getOrganizationUsers(@Param('id') id: string) {
    const orgId = Number(id);

    const permissions =
      await this.userOrganizationPermissionsService.getPermissionsBySearch(
        {
          organizationId: orgId,
        },
        this.ctx,
      );

    if (!permissions) {
      return [];
    }

    return permissions;
  }

  @UseGuards(JwtAuthGuard, OrganizationWriteGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({ type: UserOrganizationPermissionsEntity })
  @Post()
  async createPermission(
    @Body() permissionData: CreateOrganizationPermissionDto,
  ): Promise<UserOrganizationPermissions> {
    return this.userOrganizationPermissionsService.createPermission(
      {
        user: {
          connect: {
            id: permissionData.userId,
          },
        },
        organization: {
          connect: {
            id: permissionData.organizationId,
          },
        },
        admin: permissionData.admin,
        geekGuide: permissionData.geekGuide,
        librarian: permissionData.librarian,
        kiosk: permissionData.kiosk,
        readOnly: permissionData.readOnly,
      },
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, UserGuard)
  @ApiOkResponse({
    type: Number,
    description: 'Number of organization permissions for the user.',
  })
  @Get(':id/count')
  async getUserConventionCount(@Param('id') id: string): Promise<number> {
    return await this.userOrganizationPermissionsService.userOrganizationCount(
      id,
      this.ctx,
    );
  }

  @UseGuards(
    JwtAuthGuard,
    OrganizationPermissionsGuard,
    OrganizationPermissionsSelfUpdateGuard,
  )
  @ApiOkResponse({ type: UserOrganizationPermissionsEntity })
  @Delete(':id')
  async deleteOrganizationPermission(@Param('id') id: string) {
    return await this.userOrganizationPermissionsService.deletePermission(
      Number(id),
      this.ctx,
    );
  }

  @UseGuards(
    JwtAuthGuard,
    OrganizationPermissionsGuard,
    OrganizationPermissionsSelfUpdateGuard,
  )
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({ type: UserOrganizationPermissionsEntity })
  @Put(':id')
  async updateOrganizationPermission(
    @Param('id') id: string,
    @Body() permissionData: UpdateOrganizationPermissionDto,
  ) {
    return await this.userOrganizationPermissionsService.updatePermission(
      Number(id),
      {
        admin: permissionData.admin,
        geekGuide: permissionData.geekGuide,
        librarian: permissionData.librarian,
        kiosk: permissionData.kiosk,
        readOnly: permissionData.readOnly,
      },
      this.ctx,
    );
  }

  @UseGuards(JwtAuthGuard, OrganizationAdminGuard)
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @ApiOkResponse({ type: UserOrganizationPermissionsEntity })
  @Post('organization/:id/addUser')
  async addUser(
    @Param('id') id: string,
    @Body() body: AddUserToOrganizationDto,
  ) {
    return await this.organizationService.addUserByEmail(
      Number(id),
      body.email,
      {
        admin: body.admin,
        geekGuide: body.geekGuide,
        librarian: body.librarian,
        kiosk: body.kiosk,
        readOnly: body.readOnly,
      },
      this.ctx,
    );
  }
}
